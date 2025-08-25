import React, { createContext, useState, useContext, useEffect } from 'react';
import authService from './authService';

const AuthContext = createContext(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    checkAuth();
  }, []);

  const checkAuth = async () => {
    try {
      const tokens = authService.getTokens();
      if (tokens && tokens.idToken) {
        const userData = authService.decodeToken(tokens.idToken);
        setUser(userData);
      }
    } catch (err) {
      console.error('Auth check failed:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const login = async (email, password) => {
    setLoading(true);
    setError(null);
    try {
      const response = await authService.login(email, password);
      if (response.success) {
        setUser(response.user);
        return { success: true };
      }
      return response;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const loginWithCognito = () => {
    authService.redirectToLogin();
  };

  const logout = () => {
    authService.logout();
    setUser(null);
  };

  const refreshToken = async () => {
    try {
      const response = await authService.refreshToken();
      if (response.success) {
        const tokens = authService.getTokens();
        const userData = authService.decodeToken(tokens.idToken);
        setUser(userData);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Token refresh failed:', err);
      return false;
    }
  };

  const isAdmin = () => {
    return user?.['cognito:groups']?.includes('Admin') || false;
  };

  const isPresales = () => {
    return user?.['cognito:groups']?.includes('Presales') || false;
  };

  const value = {
    user,
    loading,
    error,
    login,
    loginWithCognito,
    logout,
    refreshToken,
    isAdmin,
    isPresales,
    checkAuth
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};