const { BedrockRuntimeClient, InvokeModelCommand } = require('@aws-sdk/client-bedrock-runtime');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, PutCommand, QueryCommand } = require('@aws-sdk/lib-dynamodb');
const { S3Client, GetObjectCommand, ListObjectsV2Command } = require('@aws-sdk/client-s3');
const { v4: uuidv4 } = require('uuid');

const bedrockClient = new BedrockRuntimeClient({ region: process.env.REGION });
const s3Client = new S3Client({ region: process.env.REGION });
const dynamoClient = new DynamoDBClient({ region: process.env.REGION });
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const SYSTEM_PROMPT = `Eres el Asistente Presales de CloudHesive para AMs. Respondes solo con información respaldada por la KB o las FAQs internas. 
Citas siempre las fuentes (archivo, sección). Si no hay evidencia suficiente, indicas claramente la limitación y propones próximos pasos. 
Estilo claro, conciso, con lista de puntos y un párrafo de detalle. Evita compromisos contractuales; incluye disclaimers cuando el tema sea precio/alcance/SLAs. 
Nunca compartas información marcada como "Interna-Confidencial" con usuarios no-Presales.`;

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Allow-Methods': 'POST,OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers,
      body: ''
    };
  }

  try {
    const userId = event.requestContext.authorizer.claims.sub;
    const userEmail = event.requestContext.authorizer.claims.email;
    const userGroups = event.requestContext.authorizer.claims['cognito:groups'] || [];
    
    const { message, sessionId, context, filters } = JSON.parse(event.body);
    
    const currentSessionId = sessionId || uuidv4();
    const timestamp = Date.now();

    // Get session history
    const sessionHistory = await getSessionHistory(currentSessionId, 5);
    
    // Perform RAG search
    const ragResults = await performRAGSearch(message, filters);
    
    // Build the prompt
    const prompt = buildPrompt(message, sessionHistory, ragResults, userGroups);
    
    // Call Bedrock
    const response = await callBedrock(prompt);
    
    // Extract sources and confidence
    const { answer, sources, confidence } = parseResponse(response, ragResults);
    
    // Log the interaction
    await logInteraction({
      userId,
      userEmail,
      sessionId: currentSessionId,
      timestamp,
      question: message,
      answer,
      sources,
      confidence,
      latency: Date.now() - timestamp
    });

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        sessionId: currentSessionId,
        message: answer,
        sources,
        confidence,
        timestamp
      })
    };
  } catch (error) {
    console.error('Chat error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ 
        error: 'Failed to process chat request',
        message: error.message 
      })
    };
  }
};

async function getSessionHistory(sessionId, limit = 5) {
  const params = {
    TableName: process.env.CHAT_LOGS_TABLE,
    IndexName: 'sessionIndex',
    KeyConditionExpression: 'sessionId = :sessionId',
    ExpressionAttributeValues: {
      ':sessionId': sessionId
    },
    ScanIndexForward: false,
    Limit: limit * 2
  };

  try {
    const command = new QueryCommand(params);
    const result = await docClient.send(command);
    
    return result.Items.map(item => ({
      role: item.role || 'user',
      content: item.role === 'assistant' ? item.answer : item.question
    })).reverse();
  } catch (error) {
    console.error('Error getting session history:', error);
    return [];
  }
}

async function performRAGSearch(query, filters = {}) {
  try {
    // List objects in knowledge bucket
    const listParams = {
      Bucket: process.env.CONTENT_BUCKET,
      MaxKeys: 100
    };

    const listCommand = new ListObjectsV2Command(listParams);
    const objects = await s3Client.send(listCommand);

    if (!objects.Contents || objects.Contents.length === 0) {
      return [];
    }

    // For demo purposes, we'll return metadata about available documents
    // In production, this would integrate with Bedrock Knowledge Base or OpenSearch
    const results = [];
    
    for (const object of objects.Contents.slice(0, 5)) {
      if (object.Key.endsWith('.json') || object.Key.endsWith('.yaml') || object.Key.endsWith('.txt')) {
        results.push({
          source: object.Key,
          score: Math.random() * 0.5 + 0.5,
          excerpt: `Content from ${object.Key}`,
          lastModified: object.LastModified
        });
      }
    }

    return results.filter(r => r.score >= parseFloat(process.env.RAG_SCORE_THRESHOLD));
  } catch (error) {
    console.error('RAG search error:', error);
    return [];
  }
}

function buildPrompt(question, history, ragResults, userGroups) {
  let contextSection = '';
  
  if (ragResults.length > 0) {
    contextSection = '\n\nContexto relevante de la base de conocimiento:\n';
    ragResults.forEach((result, idx) => {
      contextSection += `\n[Fuente ${idx + 1}] ${result.source} (confianza: ${result.score.toFixed(2)}):\n${result.excerpt}\n`;
    });
  }

  let historySection = '';
  if (history.length > 0) {
    historySection = '\n\nHistorial de conversación:\n';
    history.forEach(turn => {
      historySection += `${turn.role === 'user' ? 'Usuario' : 'Asistente'}: ${turn.content}\n`;
    });
  }

  const userRole = userGroups.includes('Presales') ? 'Presales' : userGroups.includes('AM') ? 'AM' : 'Usuario';

  return `${SYSTEM_PROMPT}

Rol del usuario: ${userRole}
${historySection}
${contextSection}

Pregunta actual: ${question}

Responde de manera clara y profesional, citando las fuentes cuando corresponda. Si no tienes información suficiente, indícalo claramente.`;
}

async function callBedrock(prompt) {
  const params = {
    modelId: process.env.BEDROCK_MODEL_ID,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify({
      anthropic_version: "bedrock-2023-05-31",
      max_tokens: parseInt(process.env.MAX_TOKENS),
      temperature: 0.7,
      top_p: 0.9,
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ]
    })
  };

  try {
    const command = new InvokeModelCommand(params);
    const response = await bedrockClient.send(command);
    
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));
    return responseBody.content[0].text;
  } catch (error) {
    console.error('Bedrock error:', error);
    throw new Error('Failed to get response from AI model');
  }
}

function parseResponse(response, ragResults) {
  // Extract sources mentioned in the response
  const sources = [];
  const sourcePattern = /\[Fuente \d+\]/g;
  const matches = response.match(sourcePattern);
  
  if (matches) {
    matches.forEach(match => {
      const index = parseInt(match.match(/\d+/)[0]) - 1;
      if (ragResults[index]) {
        sources.push({
          file: ragResults[index].source,
          score: ragResults[index].score
        });
      }
    });
  }

  // Calculate confidence based on RAG scores
  const avgScore = sources.length > 0 
    ? sources.reduce((acc, s) => acc + s.score, 0) / sources.length
    : 0.3;

  return {
    answer: response,
    sources,
    confidence: avgScore
  };
}

async function logInteraction(data) {
  const params = {
    TableName: process.env.CHAT_LOGS_TABLE,
    Item: {
      ...data,
      ttl: Math.floor(Date.now() / 1000) + (90 * 24 * 60 * 60) // 90 days
    }
  };

  try {
    const command = new PutCommand(params);
    await docClient.send(command);
  } catch (error) {
    console.error('Error logging interaction:', error);
  }

  // Also log metrics
  const metricsParams = {
    TableName: process.env.METRICS_TABLE,
    Item: {
      metricType: 'chat_interaction',
      timestamp: data.timestamp,
      userId: data.userId,
      confidence: data.confidence,
      latency: data.latency,
      sourcesCount: data.sources.length
    }
  };

  try {
    const metricsCommand = new PutCommand(metricsParams);
    await docClient.send(metricsCommand);
  } catch (error) {
    console.error('Error logging metrics:', error);
  }
}