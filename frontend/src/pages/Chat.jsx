import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import ReactMarkdown from 'react-markdown';
import { useAuth } from '../services/AuthContext';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function Chat() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState(null);
  const messagesEndRef = useRef(null);
  const { user } = useAuth();

  useEffect(() => {
    const storedSessionId = localStorage.getItem('session_id');
    if (storedSessionId) {
      setSessionId(storedSessionId);
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userMessage = {
      id: Date.now(),
      role: 'user',
      content: input,
      timestamp: new Date().toISOString()
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const response = await axios.post(`${API_URL}/chat`, {
        message: input,
        sessionId: sessionId,
        context: messages.slice(-10)
      });

      const assistantMessage = {
        id: Date.now() + 1,
        role: 'assistant',
        content: response.data.message,
        sources: response.data.sources,
        confidence: response.data.confidence,
        timestamp: response.data.timestamp
      };

      setMessages(prev => [...prev, assistantMessage]);
      
      if (response.data.sessionId && !sessionId) {
        setSessionId(response.data.sessionId);
        localStorage.setItem('session_id', response.data.sessionId);
      }
    } catch (error) {
      console.error('Chat error:', error);
      const errorMessage = {
        id: Date.now() + 1,
        role: 'assistant',
        content: 'Lo siento, ocurrió un error al procesar tu mensaje. Por favor, intenta nuevamente.',
        error: true,
        timestamp: new Date().toISOString()
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
  };

  const getConfidenceColor = (confidence) => {
    if (confidence >= 0.8) return 'text-green-600';
    if (confidence >= 0.6) return 'text-yellow-600';
    return 'text-red-600';
  };

  return (
    <div className="flex flex-col h-[calc(100vh-6rem)]">
      <div className="card flex-1 overflow-hidden flex flex-col">
        <div className="border-b pb-4 mb-4">
          <h2 className="text-2xl font-bold text-secondary">Chat con Asistente Presales</h2>
          <p className="text-gray-600 mt-1">
            Hola {user?.name || user?.email}, ¿en qué puedo ayudarte hoy?
          </p>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4 mb-4">
          {messages.length === 0 ? (
            <div className="text-center text-gray-500 mt-8">
              <p>No hay mensajes aún. ¡Empieza la conversación!</p>
              <div className="mt-4 space-y-2">
                <p className="text-sm">Puedes preguntar sobre:</p>
                <ul className="text-sm text-left max-w-md mx-auto">
                  <li>• Paquetes de Amazon Connect</li>
                  <li>• Soluciones de IA Generativa con Bedrock</li>
                  <li>• Programas MAP (Migration Acceleration Program)</li>
                  <li>• Arquitecturas de Data & Analytics</li>
                  <li>• Estimaciones de horas y recursos</li>
                </ul>
              </div>
            </div>
          ) : (
            messages.map((message) => (
              <div
                key={message.id}
                className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-3xl ${
                    message.role === 'user'
                      ? 'bg-primary text-white'
                      : message.error
                      ? 'bg-red-50 border border-red-200'
                      : 'bg-gray-100'
                  } rounded-lg px-4 py-3`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      {message.role === 'assistant' ? (
                        <ReactMarkdown className="prose prose-sm max-w-none">
                          {message.content}
                        </ReactMarkdown>
                      ) : (
                        <p>{message.content}</p>
                      )}
                    </div>
                    {message.role === 'assistant' && !message.error && (
                      <button
                        onClick={() => copyToClipboard(message.content)}
                        className="ml-2 text-gray-500 hover:text-gray-700"
                        title="Copiar respuesta"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                      </button>
                    )}
                  </div>
                  
                  {message.sources && message.sources.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-gray-200">
                      <p className="text-xs font-semibold mb-1">Fuentes:</p>
                      <ul className="text-xs space-y-1">
                        {message.sources.map((source, idx) => (
                          <li key={idx}>
                            • {source.file} (confianza: {(source.score * 100).toFixed(0)}%)
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  
                  {message.confidence !== undefined && (
                    <div className="mt-2 text-xs">
                      <span className={`font-semibold ${getConfidenceColor(message.confidence)}`}>
                        Confianza: {(message.confidence * 100).toFixed(0)}%
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-gray-100 rounded-lg px-4 py-3">
                <div className="flex space-x-2">
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <form onSubmit={handleSubmit} className="border-t pt-4">
          <div className="flex space-x-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Escribe tu pregunta aquí..."
              className="flex-1 input-field"
              disabled={loading}
            />
            <button
              type="submit"
              className="btn-primary"
              disabled={loading || !input.trim()}
            >
              Enviar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default Chat;