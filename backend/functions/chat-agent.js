const { BedrockAgentRuntimeClient, InvokeAgentCommand } = require('@aws-sdk/client-bedrock-agent-runtime');
const { BedrockRuntimeClient, InvokeModelCommand } = require('@aws-sdk/client-bedrock-runtime');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, PutCommand, QueryCommand } = require('@aws-sdk/lib-dynamodb');
const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');
const { v4: uuidv4 } = require('uuid');

const bedrockClient = new BedrockRuntimeClient({ region: process.env.REGION });
const bedrockAgentClient = new BedrockAgentRuntimeClient({ region: process.env.REGION });
const s3Client = new S3Client({ region: process.env.REGION });
const dynamoClient = new DynamoDBClient({ region: process.env.REGION });
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const SYSTEM_PROMPT = `Eres el Asistente Presales de CloudHesive, un partner premier de AWS especializado en soluciones cloud empresariales.

Tu rol es ayudar a los Account Managers (AMs) con información precisa sobre:
- Ofertas y paquetes de servicios (Connect, Bedrock, MAP, Data & Analytics)
- Estimaciones de horas y recursos por perfil técnico
- Alcances, exclusiones y políticas de SOW
- Mejores prácticas y metodologías de implementación
- Integraciones y arquitecturas técnicas

Directrices:
1. SIEMPRE cita las fuentes específicas de tu base de conocimiento
2. Si no tienes información confiable, indícalo claramente y sugiere escalar a Presales
3. Incluye disclaimers para temas de precios, SLAs o compromisos contractuales
4. Mantén un tono profesional pero accesible
5. Estructura las respuestas con bullets para mejor legibilidad
6. Para estimaciones, siempre indica el rango (mín-máx) y los supuestos

Formato de respuesta:
- Respuesta directa a la pregunta
- Detalles relevantes en bullets
- Fuentes: [archivo/sección]
- Nivel de confianza: Alto/Medio/Bajo
- Próximos pasos sugeridos (si aplica)`;

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Allow-Methods': 'POST,OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  try {
    const userId = event.requestContext.authorizer.claims.sub;
    const userEmail = event.requestContext.authorizer.claims.email;
    const userGroups = event.requestContext.authorizer.claims['cognito:groups'] || [];
    
    const { message, sessionId, context, filters, useAgent } = JSON.parse(event.body);
    
    const currentSessionId = sessionId || uuidv4();
    const timestamp = Date.now();

    // Get session history
    const sessionHistory = await getSessionHistory(currentSessionId, 5);
    
    let response, sources, confidence;

    if (useAgent && process.env.BEDROCK_AGENT_ID) {
      // Use Bedrock Agent for more complex interactions
      const agentResponse = await invokeBedrockAgent(message, sessionHistory, userGroups);
      response = agentResponse.answer;
      sources = agentResponse.sources;
      confidence = agentResponse.confidence;
    } else {
      // Use direct Bedrock with RAG
      const ragResults = await performRAGSearch(message, filters);
      const prompt = buildPrompt(message, sessionHistory, ragResults, userGroups);
      const bedrockResponse = await callBedrock(prompt);
      const parsed = parseResponse(bedrockResponse, ragResults);
      response = parsed.answer;
      sources = parsed.sources;
      confidence = parsed.confidence;
    }
    
    // Log the interaction
    await logInteraction({
      userId,
      userEmail,
      sessionId: currentSessionId,
      timestamp,
      question: message,
      answer: response,
      sources,
      confidence,
      latency: Date.now() - timestamp,
      useAgent: useAgent || false
    });

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        sessionId: currentSessionId,
        message: response,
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

async function invokeBedrockAgent(message, sessionHistory, userGroups) {
  const params = {
    agentId: process.env.BEDROCK_AGENT_ID,
    agentAliasId: process.env.BEDROCK_AGENT_ALIAS_ID || 'TSTALIASID',
    sessionId: uuidv4(),
    inputText: message,
    enableTrace: true,
    sessionState: {
      sessionAttributes: {
        userRole: userGroups.includes('Presales') ? 'Presales' : 
                  userGroups.includes('Admin') ? 'Admin' : 'AM',
        historyLength: String(sessionHistory.length)
      }
    }
  };

  try {
    const command = new InvokeAgentCommand(params);
    const response = await bedrockAgentClient.send(command);
    
    let fullResponse = '';
    const sources = [];
    
    for await (const chunk of response.completion) {
      if (chunk.chunk) {
        fullResponse += chunk.chunk.bytes ? 
          new TextDecoder().decode(chunk.chunk.bytes) : '';
      }
      
      if (chunk.trace?.trace?.orchestrationTrace?.rationale) {
        // Extract sources from agent reasoning
        const rationale = chunk.trace.trace.orchestrationTrace.rationale.text;
        const sourceMatch = rationale.match(/Source: ([^\n]+)/g);
        if (sourceMatch) {
          sourceMatch.forEach(match => {
            const source = match.replace('Source: ', '');
            if (!sources.find(s => s.file === source)) {
              sources.push({ file: source, score: 0.85 });
            }
          });
        }
      }
    }

    return {
      answer: fullResponse,
      sources,
      confidence: sources.length > 0 ? 0.85 : 0.6
    };
  } catch (error) {
    console.error('Bedrock Agent error:', error);
    throw new Error('Failed to get response from Bedrock Agent');
  }
}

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
    // In production, integrate with Bedrock Knowledge Base
    // For now, search S3 content
    const searchTerms = query.toLowerCase().split(' ');
    const results = [];
    
    // Search in FAQs
    const faqData = await getS3Content('faqs/main.yaml');
    if (faqData) {
      const faqMatches = searchFAQs(faqData, searchTerms);
      results.push(...faqMatches);
    }
    
    // Search in documents
    const docList = await listS3Documents();
    for (const doc of docList.slice(0, 5)) {
      const content = await getS3Content(doc.Key);
      if (content) {
        const score = calculateRelevance(content, searchTerms);
        if (score > 0.3) {
          results.push({
            source: doc.Key,
            score,
            excerpt: extractExcerpt(content, searchTerms),
            lastModified: doc.LastModified
          });
        }
      }
    }
    
    return results
      .sort((a, b) => b.score - a.score)
      .slice(0, parseInt(process.env.RAG_TOP_K))
      .filter(r => r.score >= parseFloat(process.env.RAG_SCORE_THRESHOLD));
  } catch (error) {
    console.error('RAG search error:', error);
    return [];
  }
}

async function getS3Content(key) {
  try {
    const command = new GetObjectCommand({
      Bucket: process.env.CONTENT_BUCKET,
      Key: key
    });
    const response = await s3Client.send(command);
    return await response.Body.transformToString();
  } catch (error) {
    console.error(`Error reading S3 content ${key}:`, error);
    return null;
  }
}

async function listS3Documents() {
  const { ListObjectsV2Command } = require('@aws-sdk/client-s3');
  try {
    const command = new ListObjectsV2Command({
      Bucket: process.env.CONTENT_BUCKET,
      MaxKeys: 100
    });
    const response = await s3Client.send(command);
    return response.Contents || [];
  } catch (error) {
    console.error('Error listing S3 documents:', error);
    return [];
  }
}

function searchFAQs(yamlContent, searchTerms) {
  try {
    const yaml = require('js-yaml');
    const data = yaml.load(yamlContent);
    const results = [];
    
    if (data.faqs) {
      data.faqs.forEach(faq => {
        const textToSearch = `${faq.q} ${faq.a} ${faq.category}`.toLowerCase();
        const matchCount = searchTerms.filter(term => textToSearch.includes(term)).length;
        
        if (matchCount > 0) {
          results.push({
            source: `FAQ: ${faq.category} - ${faq.id}`,
            score: (matchCount / searchTerms.length) * (faq.confidence || 0.8),
            excerpt: faq.a.substring(0, 200),
            metadata: {
              category: faq.category,
              lastReviewed: faq.last_reviewed
            }
          });
        }
      });
    }
    
    return results;
  } catch (error) {
    console.error('Error parsing FAQ YAML:', error);
    return [];
  }
}

function calculateRelevance(content, searchTerms) {
  const lowerContent = content.toLowerCase();
  const matchCount = searchTerms.filter(term => lowerContent.includes(term)).length;
  return matchCount / searchTerms.length;
}

function extractExcerpt(content, searchTerms, maxLength = 200) {
  const lowerContent = content.toLowerCase();
  let firstMatch = content.length;
  
  searchTerms.forEach(term => {
    const index = lowerContent.indexOf(term);
    if (index !== -1 && index < firstMatch) {
      firstMatch = index;
    }
  });
  
  const start = Math.max(0, firstMatch - 50);
  const excerpt = content.substring(start, start + maxLength);
  
  return (start > 0 ? '...' : '') + excerpt + (start + maxLength < content.length ? '...' : '');
}

function buildPrompt(question, history, ragResults, userGroups) {
  let contextSection = '';
  
  if (ragResults.length > 0) {
    contextSection = '\n\n## Contexto relevante de la base de conocimiento:\n';
    ragResults.forEach((result, idx) => {
      contextSection += `\n### [Fuente ${idx + 1}] ${result.source}\n`;
      contextSection += `Confianza: ${(result.score * 100).toFixed(0)}%\n`;
      contextSection += `Contenido: ${result.excerpt}\n`;
      if (result.metadata) {
        contextSection += `Metadata: ${JSON.stringify(result.metadata)}\n`;
      }
    });
  }

  let historySection = '';
  if (history.length > 0) {
    historySection = '\n\n## Historial de conversación:\n';
    history.slice(-3).forEach(turn => {
      historySection += `${turn.role === 'user' ? '👤 Usuario' : '🤖 Asistente'}: ${turn.content}\n\n`;
    });
  }

  const userRole = userGroups.includes('Presales') ? 'Presales' : 
                   userGroups.includes('Admin') ? 'Admin' : 'AM';

  return `${SYSTEM_PROMPT}

## Información del usuario:
- Rol: ${userRole}
- Tiene acceso a: ${userRole === 'Presales' || userRole === 'Admin' ? 'información completa incluyendo datos confidenciales' : 'información pública y general'}

${historySection}
${contextSection}

## Pregunta actual del usuario:
${question}

## Instrucciones para tu respuesta:
1. Responde de manera clara y estructurada
2. Cita las fuentes específicas cuando uses información del contexto
3. Indica tu nivel de confianza basado en la calidad de las fuentes
4. Si no tienes información suficiente, sugiere alternativas o escalación
5. Incluye disclaimers cuando sea apropiado`;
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
      top_k: 250,
      stop_sequences: ["\n\nHuman:", "\n\nAssistant:"],
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ],
      system: SYSTEM_PROMPT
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
  const sources = [];
  const sourcePattern = /\[Fuente \d+\]|\[FAQ: [^\]]+\]/g;
  const matches = response.match(sourcePattern);
  
  if (matches) {
    matches.forEach(match => {
      if (match.startsWith('[Fuente')) {
        const index = parseInt(match.match(/\d+/)[0]) - 1;
        if (ragResults[index]) {
          sources.push({
            file: ragResults[index].source,
            score: ragResults[index].score,
            metadata: ragResults[index].metadata
          });
        }
      } else if (match.startsWith('[FAQ:')) {
        sources.push({
          file: match.replace('[', '').replace(']', ''),
          score: 0.9,
          type: 'FAQ'
        });
      }
    });
  }

  // Extract confidence level from response
  let confidence = 0.7; // default
  if (response.includes('Nivel de confianza: Alto')) confidence = 0.9;
  else if (response.includes('Nivel de confianza: Medio')) confidence = 0.7;
  else if (response.includes('Nivel de confianza: Bajo')) confidence = 0.5;
  
  // Adjust based on sources
  if (sources.length > 0) {
    const avgScore = sources.reduce((acc, s) => acc + s.score, 0) / sources.length;
    confidence = Math.max(confidence, avgScore);
  }

  return {
    answer: response,
    sources,
    confidence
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

  // Log metrics
  const metricsParams = {
    TableName: process.env.METRICS_TABLE,
    Item: {
      metricType: 'chat_interaction',
      timestamp: data.timestamp,
      userId: data.userId,
      confidence: data.confidence,
      latency: data.latency,
      sourcesCount: data.sources.length,
      useAgent: data.useAgent
    }
  };

  try {
    const metricsCommand = new PutCommand(metricsParams);
    await docClient.send(metricsCommand);
  } catch (error) {
    console.error('Error logging metrics:', error);
  }
}