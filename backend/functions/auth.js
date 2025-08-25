const { CognitoIdentityProviderClient, AdminInitiateAuthCommand, AdminGetUserCommand } = require('@aws-sdk/client-cognito-identity-provider');

const cognitoClient = new CognitoIdentityProviderClient({ region: process.env.REGION });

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
    const { action, email, password, refreshToken } = JSON.parse(event.body);

    switch (action) {
      case 'login':
        return await handleLogin(email, password, headers);
      case 'refresh':
        return await handleRefresh(refreshToken, headers);
      case 'getUserInfo':
        return await handleGetUserInfo(email, headers);
      default:
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({ error: 'Invalid action' })
        };
    }
  } catch (error) {
    console.error('Auth error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Authentication failed', message: error.message })
    };
  }
};

async function handleLogin(email, password, headers) {
  const params = {
    UserPoolId: process.env.USER_POOL_ID,
    ClientId: process.env.CLIENT_ID,
    AuthFlow: 'ADMIN_NO_SRP_AUTH',
    AuthParameters: {
      USERNAME: email,
      PASSWORD: password
    }
  };

  try {
    const command = new AdminInitiateAuthCommand(params);
    const response = await cognitoClient.send(command);

    if (response.ChallengeName) {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          challengeName: response.ChallengeName,
          session: response.Session,
          challengeParameters: response.ChallengeParameters
        })
      };
    }

    const userInfo = await getUserGroups(email);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        tokens: {
          idToken: response.AuthenticationResult.IdToken,
          accessToken: response.AuthenticationResult.AccessToken,
          refreshToken: response.AuthenticationResult.RefreshToken,
          expiresIn: response.AuthenticationResult.ExpiresIn
        },
        user: userInfo
      })
    };
  } catch (error) {
    console.error('Login error:', error);
    
    if (error.name === 'NotAuthorizedException') {
      return {
        statusCode: 401,
        headers,
        body: JSON.stringify({ error: 'Invalid credentials' })
      };
    }
    
    if (error.name === 'UserNotFoundException') {
      return {
        statusCode: 404,
        headers,
        body: JSON.stringify({ error: 'User not found' })
      };
    }

    throw error;
  }
}

async function handleRefresh(refreshToken, headers) {
  const params = {
    UserPoolId: process.env.USER_POOL_ID,
    ClientId: process.env.CLIENT_ID,
    AuthFlow: 'REFRESH_TOKEN_AUTH',
    AuthParameters: {
      REFRESH_TOKEN: refreshToken
    }
  };

  try {
    const command = new AdminInitiateAuthCommand(params);
    const response = await cognitoClient.send(command);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        tokens: {
          idToken: response.AuthenticationResult.IdToken,
          accessToken: response.AuthenticationResult.AccessToken,
          expiresIn: response.AuthenticationResult.ExpiresIn
        }
      })
    };
  } catch (error) {
    console.error('Refresh error:', error);
    return {
      statusCode: 401,
      headers,
      body: JSON.stringify({ error: 'Token refresh failed' })
    };
  }
}

async function handleGetUserInfo(email, headers) {
  try {
    const userInfo = await getUserGroups(email);
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ user: userInfo })
    };
  } catch (error) {
    console.error('Get user info error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Failed to get user info' })
    };
  }
}

async function getUserGroups(username) {
  const params = {
    UserPoolId: process.env.USER_POOL_ID,
    Username: username
  };

  try {
    const command = new AdminGetUserCommand(params);
    const response = await cognitoClient.send(command);

    const attributes = {};
    response.UserAttributes.forEach(attr => {
      attributes[attr.Name] = attr.Value;
    });

    return {
      username: response.Username,
      email: attributes.email,
      name: attributes.name || attributes.given_name || '',
      groups: response.UserGroups || [],
      attributes
    };
  } catch (error) {
    console.error('Get user groups error:', error);
    return {
      username,
      email: username,
      groups: []
    };
  }
}