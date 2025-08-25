import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useAuth } from '../services/AuthContext';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function Admin() {
  const [activeTab, setActiveTab] = useState('content');
  const [content, setContent] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const { isAdmin, isPresales } = useAuth();

  useEffect(() => {
    loadContent();
    loadMetrics();
  }, []);

  const loadContent = async () => {
    setLoading(true);
    try {
      const response = await axios.get(`${API_URL}/admin?action=list-content`);
      setContent(response.data.contents || []);
    } catch (error) {
      console.error('Error loading content:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadMetrics = async () => {
    try {
      const response = await axios.get(`${API_URL}/admin?action=get-metrics`);
      setMetrics(response.data);
    } catch (error) {
      console.error('Error loading metrics:', error);
    }
  };

  const loadLogs = async () => {
    setLoading(true);
    try {
      const response = await axios.get(`${API_URL}/admin?action=get-logs&limit=50`);
      setLogs(response.data.logs || []);
    } catch (error) {
      console.error('Error loading logs:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e) => {
    e.preventDefault();
    if (!uploadFile) return;

    setLoading(true);
    const reader = new FileReader();
    
    reader.onload = async (event) => {
      try {
        const base64Content = event.target.result.split(',')[1];
        await axios.post(`${API_URL}/admin`, {
          action: 'upload-content',
          fileName: uploadFile.name,
          content: base64Content,
          contentType: uploadFile.type
        });
        
        setUploadFile(null);
        loadContent();
        alert('Archivo subido exitosamente');
      } catch (error) {
        console.error('Error uploading file:', error);
        alert('Error al subir el archivo');
      } finally {
        setLoading(false);
      }
    };
    
    reader.readAsDataURL(uploadFile);
  };

  const handleDeleteContent = async (key) => {
    if (!confirm(`¿Estás seguro de eliminar ${key}?`)) return;
    
    setLoading(true);
    try {
      await axios.post(`${API_URL}/admin`, {
        action: 'delete-content',
        key
      });
      loadContent();
    } catch (error) {
      console.error('Error deleting content:', error);
      alert('Error al eliminar el contenido');
    } finally {
      setLoading(false);
    }
  };

  const handleReindex = async () => {
    if (!confirm('¿Iniciar reindexación de la base de conocimiento?')) return;
    
    setLoading(true);
    try {
      const response = await axios.post(`${API_URL}/admin`, {
        action: 'reindex'
      });
      alert(response.data.message);
    } catch (error) {
      console.error('Error reindexing:', error);
      alert('Error al reindexar');
    } finally {
      setLoading(false);
    }
  };

  if (!isAdmin() && !isPresales()) {
    return (
      <div className="card">
        <h2 className="text-2xl font-bold text-red-600 mb-4">Acceso Denegado</h2>
        <p>No tienes permisos para acceder a esta sección.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="card">
        <h2 className="text-2xl font-bold text-secondary mb-4">Panel de Administración</h2>
        
        <div className="border-b border-gray-200">
          <nav className="-mb-px flex space-x-8">
            <button
              onClick={() => setActiveTab('content')}
              className={`py-2 px-1 border-b-2 font-medium text-sm ${
                activeTab === 'content'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              Contenido
            </button>
            <button
              onClick={() => {
                setActiveTab('metrics');
                loadMetrics();
              }}
              className={`py-2 px-1 border-b-2 font-medium text-sm ${
                activeTab === 'metrics'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              Métricas
            </button>
            <button
              onClick={() => {
                setActiveTab('logs');
                loadLogs();
              }}
              className={`py-2 px-1 border-b-2 font-medium text-sm ${
                activeTab === 'logs'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              Logs
            </button>
          </nav>
        </div>

        <div className="mt-6">
          {activeTab === 'content' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="text-lg font-semibold">Base de Conocimiento</h3>
                <div className="space-x-2">
                  <button
                    onClick={handleReindex}
                    className="btn-secondary text-sm"
                    disabled={loading}
                  >
                    Reindexar
                  </button>
                </div>
              </div>

              <form onSubmit={handleFileUpload} className="border rounded-lg p-4 bg-gray-50">
                <h4 className="font-medium mb-2">Subir Nuevo Contenido</h4>
                <div className="flex space-x-2">
                  <input
                    type="file"
                    onChange={(e) => setUploadFile(e.target.files[0])}
                    className="flex-1"
                    accept=".pdf,.txt,.json,.yaml,.yml,.csv"
                  />
                  <button
                    type="submit"
                    className="btn-primary text-sm"
                    disabled={!uploadFile || loading}
                  >
                    Subir
                  </button>
                </div>
              </form>

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Archivo
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Tamaño
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Última Modificación
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {content.map((item) => (
                      <tr key={item.key}>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                          {item.key}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {(item.size / 1024).toFixed(2)} KB
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {new Date(item.lastModified).toLocaleString()}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm">
                          <button
                            onClick={() => handleDeleteContent(item.key)}
                            className="text-red-600 hover:text-red-900"
                            disabled={loading}
                          >
                            Eliminar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {content.length === 0 && (
                  <p className="text-center py-4 text-gray-500">No hay contenido disponible</p>
                )}
              </div>
            </div>
          )}

          {activeTab === 'metrics' && metrics && (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold">Métricas de las Últimas 24 Horas</h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-gray-50 rounded-lg p-4">
                  <p className="text-sm text-gray-600">Total de Interacciones</p>
                  <p className="text-2xl font-bold text-secondary">{metrics.totalInteractions}</p>
                </div>
                <div className="bg-gray-50 rounded-lg p-4">
                  <p className="text-sm text-gray-600">Usuarios Únicos</p>
                  <p className="text-2xl font-bold text-secondary">{metrics.uniqueUsers}</p>
                </div>
                <div className="bg-gray-50 rounded-lg p-4">
                  <p className="text-sm text-gray-600">Confianza Promedio</p>
                  <p className="text-2xl font-bold text-secondary">{metrics.averageConfidence}%</p>
                </div>
                <div className="bg-gray-50 rounded-lg p-4">
                  <p className="text-sm text-gray-600">Latencia Promedio</p>
                  <p className="text-2xl font-bold text-secondary">{metrics.averageLatency}ms</p>
                </div>
              </div>

              {metrics.hourlyDistribution && (
                <div className="bg-gray-50 rounded-lg p-4">
                  <h4 className="font-medium mb-2">Distribución por Hora</h4>
                  <div className="space-y-1">
                    {Object.entries(metrics.hourlyDistribution).map(([hour, count]) => (
                      <div key={hour} className="flex items-center">
                        <span className="w-12 text-sm">{hour}:00</span>
                        <div className="flex-1 bg-gray-200 rounded-full h-4 ml-2">
                          <div
                            className="bg-primary h-4 rounded-full"
                            style={{ width: `${(count / Math.max(...Object.values(metrics.hourlyDistribution))) * 100}%` }}
                          ></div>
                        </div>
                        <span className="ml-2 text-sm">{count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'logs' && (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold">Logs de Chat Recientes</h3>
              
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Timestamp
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Usuario
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Pregunta
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Confianza
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Latencia
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {logs.map((log, idx) => (
                      <tr key={idx}>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {new Date(log.timestamp).toLocaleString()}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {log.userEmail || 'N/A'}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-900 max-w-xs truncate">
                          {log.question}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm">
                          <span className={`font-semibold ${
                            log.confidence >= 0.8 ? 'text-green-600' :
                            log.confidence >= 0.6 ? 'text-yellow-600' :
                            'text-red-600'
                          }`}>
                            {log.confidence ? `${(log.confidence * 100).toFixed(0)}%` : 'N/A'}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {log.latency ? `${log.latency}ms` : 'N/A'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {logs.length === 0 && (
                  <p className="text-center py-4 text-gray-500">No hay logs disponibles</p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default Admin;