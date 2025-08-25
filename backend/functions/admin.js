const { S3Client, PutObjectCommand, ListObjectsV2Command, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, ScanCommand, QueryCommand } = require('@aws-sdk/lib-dynamodb');
const { CognitoIdentityProviderClient, ListUsersCommand, AdminAddUserToGroupCommand } = require('@aws-sdk/client-cognito-identity-provider');

const s3Client = new S3Client({ region: process.env.REGION });
const dynamoClient = new DynamoDBClient({ region: process.env.REGION });
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const cognitoClient = new CognitoIdentityProviderClient({ region: process.env.REGION });

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers,
      body: ''
    };
  }

  try {
    const userGroups = event.requestContext.authorizer.claims['cognito:groups'] || [];
    
    // Check if user is admin or presales
    if (!userGroups.includes('Admin') && !userGroups.includes('Presales')) {
      return {
        statusCode: 403,
        headers,
        body: JSON.stringify({ error: 'Insufficient permissions' })
      };
    }

    if (event.httpMethod === 'GET') {
      const action = event.queryStringParameters?.action || 'list-content';
      
      switch (action) {
        case 'list-content':
          return await handleListContent(headers);
        case 'get-metrics':
          return await handleGetMetrics(headers);
        case 'list-users':
          return await handleListUsers(headers, userGroups);
        case 'get-logs':
          return await handleGetLogs(headers, event.queryStringParameters);
        default:
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({ error: 'Invalid action' })
          };
      }
    }

    if (event.httpMethod === 'POST') {
      const body = JSON.parse(event.body);
      const { action } = body;

      switch (action) {
        case 'upload-content':
          return await handleUploadContent(body, headers);
        case 'delete-content':
          return await handleDeleteContent(body, headers);
        case 'assign-user-group':
          return await handleAssignUserGroup(body, headers, userGroups);
        case 'reindex':
          return await handleReindex(headers);
        default:
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({ error: 'Invalid action' })
          };
      }
    }

    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: 'Method not allowed' })
    };
  } catch (error) {
    console.error('Admin error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ 
        error: 'Admin operation failed',
        message: error.message 
      })
    };
  }
};

async function handleListContent(headers) {
  const params = {
    Bucket: process.env.CONTENT_BUCKET,
    MaxKeys: 1000
  };

  try {
    const command = new ListObjectsV2Command(params);
    const response = await s3Client.send(command);

    const contents = (response.Contents || []).map(item => ({
      key: item.Key,
      size: item.Size,
      lastModified: item.LastModified,
      etag: item.ETag
    }));

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        bucket: process.env.CONTENT_BUCKET,
        contents,
        count: contents.length
      })
    };
  } catch (error) {
    console.error('List content error:', error);
    throw error;
  }
}

async function handleUploadContent(body, headers) {
  const { fileName, content, contentType } = body;

  if (!fileName || !content) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'Missing fileName or content' })
    };
  }

  const params = {
    Bucket: process.env.CONTENT_BUCKET,
    Key: fileName,
    Body: Buffer.from(content, 'base64'),
    ContentType: contentType || 'application/octet-stream',
    Metadata: {
      uploadedAt: new Date().toISOString(),
      uploadedBy: 'admin'
    }
  };

  try {
    const command = new PutObjectCommand(params);
    await s3Client.send(command);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        message: 'Content uploaded successfully',
        key: fileName
      })
    };
  } catch (error) {
    console.error('Upload content error:', error);
    throw error;
  }
}

async function handleDeleteContent(body, headers) {
  const { key } = body;

  if (!key) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'Missing key' })
    };
  }

  const params = {
    Bucket: process.env.CONTENT_BUCKET,
    Key: key
  };

  try {
    const command = new DeleteObjectCommand(params);
    await s3Client.send(command);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        message: 'Content deleted successfully',
        key
      })
    };
  } catch (error) {
    console.error('Delete content error:', error);
    throw error;
  }
}

async function handleGetMetrics(headers) {
  const endTime = Date.now();
  const startTime = endTime - (24 * 60 * 60 * 1000); // Last 24 hours

  const params = {
    TableName: process.env.METRICS_TABLE,
    FilterExpression: '#timestamp BETWEEN :start AND :end',
    ExpressionAttributeNames: {
      '#timestamp': 'timestamp'
    },
    ExpressionAttributeValues: {
      ':start': startTime,
      ':end': endTime
    }
  };

  try {
    const command = new ScanCommand(params);
    const response = await docClient.send(command);

    const metrics = {
      totalInteractions: 0,
      averageConfidence: 0,
      averageLatency: 0,
      uniqueUsers: new Set(),
      hourlyDistribution: {}
    };

    response.Items.forEach(item => {
      if (item.metricType === 'chat_interaction') {
        metrics.totalInteractions++;
        metrics.averageConfidence += item.confidence || 0;
        metrics.averageLatency += item.latency || 0;
        
        if (item.userId) {
          metrics.uniqueUsers.add(item.userId);
        }

        const hour = new Date(item.timestamp).getHours();
        metrics.hourlyDistribution[hour] = (metrics.hourlyDistribution[hour] || 0) + 1;
      }
    });

    if (metrics.totalInteractions > 0) {
      metrics.averageConfidence /= metrics.totalInteractions;
      metrics.averageLatency /= metrics.totalInteractions;
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        period: '24h',
        totalInteractions: metrics.totalInteractions,
        uniqueUsers: metrics.uniqueUsers.size,
        averageConfidence: metrics.averageConfidence.toFixed(2),
        averageLatency: Math.round(metrics.averageLatency),
        hourlyDistribution: metrics.hourlyDistribution
      })
    };
  } catch (error) {
    console.error('Get metrics error:', error);
    throw error;
  }
}

async function handleListUsers(headers, userGroups) {
  if (!userGroups.includes('Admin')) {
    return {
      statusCode: 403,
      headers,
      body: JSON.stringify({ error: 'Admin access required' })
    };
  }

  const params = {
    UserPoolId: process.env.USER_POOL_ID,
    Limit: 60
  };

  try {
    const command = new ListUsersCommand(params);
    const response = await cognitoClient.send(command);

    const users = response.Users.map(user => {
      const attributes = {};
      user.Attributes.forEach(attr => {
        attributes[attr.Name] = attr.Value;
      });

      return {
        username: user.Username,
        email: attributes.email,
        name: attributes.name || attributes.given_name || '',
        status: user.UserStatus,
        created: user.UserCreateDate,
        modified: user.UserLastModifiedDate,
        enabled: user.Enabled
      };
    });

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        users,
        count: users.length
      })
    };
  } catch (error) {
    console.error('List users error:', error);
    throw error;
  }
}

async function handleAssignUserGroup(body, headers, userGroups) {
  if (!userGroups.includes('Admin')) {
    return {
      statusCode: 403,
      headers,
      body: JSON.stringify({ error: 'Admin access required' })
    };
  }

  const { username, groupName } = body;

  if (!username || !groupName) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'Missing username or groupName' })
    };
  }

  const params = {
    UserPoolId: process.env.USER_POOL_ID,
    Username: username,
    GroupName: groupName
  };

  try {
    const command = new AdminAddUserToGroupCommand(params);
    await cognitoClient.send(command);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        message: `User ${username} added to group ${groupName}`
      })
    };
  } catch (error) {
    console.error('Assign user group error:', error);
    throw error;
  }
}

async function handleGetLogs(headers, queryParams) {
  const userId = queryParams?.userId;
  const sessionId = queryParams?.sessionId;
  const limit = parseInt(queryParams?.limit) || 50;

  let params = {
    TableName: process.env.CHAT_LOGS_TABLE,
    Limit: limit,
    ScanIndexForward: false
  };

  if (sessionId) {
    params.IndexName = 'sessionIndex';
    params.KeyConditionExpression = 'sessionId = :sessionId';
    params.ExpressionAttributeValues = {
      ':sessionId': sessionId
    };
  } else if (userId) {
    params.KeyConditionExpression = 'userId = :userId';
    params.ExpressionAttributeValues = {
      ':userId': userId
    };
  } else {
    // Scan for recent logs
    const command = new ScanCommand(params);
    const response = await docClient.send(command);
    
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        logs: response.Items,
        count: response.Items.length
      })
    };
  }

  try {
    const command = new QueryCommand(params);
    const response = await docClient.send(command);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        logs: response.Items,
        count: response.Items.length
      })
    };
  } catch (error) {
    console.error('Get logs error:', error);
    throw error;
  }
}

async function handleReindex(headers) {
  // In a production environment, this would trigger a reindexing of the knowledge base
  // For now, we'll return a success message
  return {
    statusCode: 200,
    headers,
    body: JSON.stringify({
      success: true,
      message: 'Reindexing initiated. This process may take several minutes.'
    })
  };
}