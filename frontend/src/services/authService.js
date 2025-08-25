import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const COGNITO_DOMAIN = import.meta.env.VITE_COGNITO_DOMAIN;
const CLIENT_ID = import.meta.env.VITE_USER_POOL_CLIENT_ID;
const REDIRECT_URI = import.meta.env.VITE_REDIRECT_URI || window.location.origin + '/callback';

class AuthService {
  constructor() {
    this.tokens = this.loadTokens();
    this.setupAxiosInterceptors();
  }

  setupAxiosInterceptors() {
    axios.interceptors.request.use(
      (config) => {
        const token = this.getAccessToken();
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    axios.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config;
        if (error.response?.status === 401 && !originalRequest._retry) {
          originalRequest._retry = true;
          const refreshed = await this.refreshToken();
          if (refreshed) {
            originalRequest.headers.Authorization = `Bearer ${this.getAccessToken()}`;
            return axios(originalRequest);
          }
        }
        return Promise.reject(error);
      }
    );
  }

  loadTokens() {
    const stored = localStorage.getItem('auth_tokens');
    return stored ? JSON.parse(stored) : null;
  }

  saveTokens(tokens) {
    this.tokens = tokens;
    localStorage.setItem('auth_tokens', JSON.stringify(tokens));
  }

  clearTokens() {
    this.tokens = null;
    localStorage.removeItem('auth_tokens');
    localStorage.removeItem('session_id');
  }

  getTokens() {
    return this.tokens;
  }

  getAccessToken() {
    return this.tokens?.accessToken;
  }

  getIdToken() {
    return this.tokens?.idToken;
  }

  decodeToken(token) {
    try {
      const base64Url = token.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );
      return JSON.parse(jsonPayload);
    } catch (error) {
      console.error('Error decoding token:', error);
      return null;
    }
  }

  isTokenExpired(token) {
    if (!token) return true;
    const decoded = this.decodeToken(token);
    if (!decoded || !decoded.exp) return true;
    return decoded.exp * 1000 < Date.now();
  }

  async login(email, password) {
    try {
      const response = await axios.post(`${API_URL}/auth`, {
        action: 'login',
        email,
        password
      });

      if (response.data.success) {
        this.saveTokens(response.data.tokens);
        return response.data;
      }

      return response.data;
    } catch (error) {
      console.error('Login error:', error);
      throw error;
    }
  }

  redirectToLogin() {
    const loginUrl = `https://${COGNITO_DOMAIN}/login?client_id=${CLIENT_ID}&response_type=code&scope=email+openid+profile&redirect_uri=${encodeURIComponent(REDIRECT_URI)}`;
    window.location.href = loginUrl;
  }

  async handleCallback(code) {
    try {
      const response = await axios.post(`${API_URL}/auth`, {
        action: 'exchangeCode',
        code,
        redirectUri: REDIRECT_URI
      });

      if (response.data.success) {
        this.saveTokens(response.data.tokens);
        return response.data;
      }

      throw new Error('Failed to exchange code');
    } catch (error) {
      console.error('Callback error:', error);
      throw error;
    }
  }

  async refreshToken() {
    if (!this.tokens?.refreshToken) {
      return { success: false };
    }

    try {
      const response = await axios.post(`${API_URL}/auth`, {
        action: 'refresh',
        refreshToken: this.tokens.refreshToken
      });

      if (response.data.success) {
        this.saveTokens({
          ...this.tokens,
          ...response.data.tokens
        });
        return response.data;
      }

      return { success: false };
    } catch (error) {
      console.error('Refresh token error:', error);
      this.clearTokens();
      return { success: false };
    }
  }

  logout() {
    this.clearTokens();
    const logoutUrl = `https://${COGNITO_DOMAIN}/logout?client_id=${CLIENT_ID}&logout_uri=${encodeURIComponent(window.location.origin)}`;
    window.location.href = logoutUrl;
  }

  isAuthenticated() {
    const token = this.getIdToken();
    return token && !this.isTokenExpired(token);
  }
}

export default new AuthService();