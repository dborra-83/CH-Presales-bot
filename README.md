# CloudHesive Presales Bot 🤖

[![AWS](https://img.shields.io/badge/AWS-Bedrock-orange)](https://aws.amazon.com/bedrock/)
[![Claude](https://img.shields.io/badge/Claude-3.5%20Sonnet-blue)](https://www.anthropic.com/claude)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Deploy](https://img.shields.io/badge/Deploy-CDK-purple)](https://aws.amazon.com/cdk/)

Sistema serverless inteligente de chatbot para Account Managers de CloudHesive, potenciado por Amazon Bedrock y Claude 3.5 Sonnet. Proporciona respuestas instantáneas sobre servicios, estimaciones y mejores prácticas de AWS.

## 🌟 Características Principales

- **IA Avanzada**: Integración con Claude 3.5 Sonnet vía Amazon Bedrock
- **RAG (Retrieval-Augmented Generation)**: Base de conocimiento actualizable con documentos técnicos
- **Autenticación Segura**: AWS Cognito con MFA y grupos de usuarios
- **Panel de Administración**: Gestión de contenido y métricas en tiempo real
- **100% Serverless**: Sin servidores que mantener, escalado automático
- **Multi-rol**: Acceso diferenciado para AM, Presales y Admin
- **Citas de Fuentes**: Cada respuesta incluye referencias y nivel de confianza

## 🏗️ Arquitectura

```mermaid
graph TB
    subgraph "Frontend"
        A[React SPA] --> B[CloudFront CDN]
        B --> C[S3 Static Hosting]
    end
    
    subgraph "Authentication"
        D[Cognito User Pool] --> E[JWT Tokens]
    end
    
    subgraph "API Layer"
        F[API Gateway] --> G[Lambda Functions]
        F --> H[Cognito Authorizer]
    end
    
    subgraph "Backend Services"
        G --> I[Bedrock Claude 3.5]
        G --> J[DynamoDB Logs]
        G --> K[S3 Knowledge Base]
        I --> L[RAG Processing]
    end
    
    subgraph "Monitoring"
        M[CloudWatch] --> N[Metrics & Logs]
        O[X-Ray] --> P[Tracing]
    end
    
    A --> D
    A --> F
    H --> D
```

## 📋 Pre-requisitos

- **Node.js** 18+ y npm
- **AWS CLI** configurado con credenciales
- **AWS CDK** CLI: `npm install -g aws-cdk`
- **Cuenta AWS** con permisos administrativos
- **Amazon Bedrock** habilitado en us-east-1
- **Git** para control de versiones

## 🚀 Instalación Rápida

### 1. Clonar el Repositorio

```bash
git clone https://github.com/dborra-83/CH-Presales-bot.git
cd CH-Presales-bot
```

### 2. Configurar AWS y Desplegar

```bash
# Instalar dependencias del backend
cd backend/layers/nodejs && npm install && cd ../../..

# Desplegar infraestructura
cd infra
npm install
cdk bootstrap aws://ACCOUNT_ID/us-east-1
cdk deploy --all --require-approval never
```

### 3. Configurar Frontend

```bash
cd ../frontend
cp .env.example .env
# Editar .env con los outputs del CDK deployment
npm install
npm run build

# Subir a S3
aws s3 sync dist/ s3://YOUR_FRONTEND_BUCKET --delete
```

### 4. Crear Usuario Inicial

```bash
# Crear usuario admin
aws cognito-idp admin-create-user \
  --user-pool-id YOUR_USER_POOL_ID \
  --username admin@cloudhesive.com \
  --user-attributes Name=email,Value=admin@cloudhesive.com \
  --temporary-password "TempPass123!" \
  --message-action SUPPRESS

# Asignar al grupo Admin
aws cognito-idp admin-add-user-to-group \
  --user-pool-id YOUR_USER_POOL_ID \
  --username admin@cloudhesive.com \
  --group-name Admin
```

## 📚 Estructura del Proyecto

```
CH-Presales-bot/
├── infra/                      # Infraestructura CDK
│   ├── lib/
│   │   ├── app.ts             # Punto de entrada CDK
│   │   └── ch-presales-bot-stack.ts  # Stack principal
│   ├── config.json            # Configuración del sistema
│   └── package.json
├── backend/                    # Funciones Lambda
│   ├── functions/
│   │   ├── auth.js           # Autenticación
│   │   ├── chat.js           # Chat básico
│   │   ├── chat-agent.js     # Chat con Bedrock Agent
│   │   └── admin.js          # Panel admin
│   └── layers/
│       └── nodejs/           # Dependencias compartidas
├── frontend/                  # Aplicación React
│   ├── src/
│   │   ├── pages/           # Páginas principales
│   │   ├── components/      # Componentes reutilizables
│   │   └── services/        # Servicios y contextos
│   └── package.json
├── content-templates/        # Plantillas de contenido
│   ├── faqs.yaml           # Preguntas frecuentes
│   ├── horas_por_perfil.csv # Estimaciones
│   └── exclusiones.yaml    # Políticas
├── docs/                    # Documentación adicional
├── tests/                   # Suite de pruebas
└── README.md               # Este archivo
```

## 🔧 Configuración

### Variables de Entorno Frontend (.env)

```env
VITE_API_URL=https://api-id.execute-api.us-east-1.amazonaws.com/prod
VITE_USER_POOL_ID=us-east-1_XXXXXXXXX
VITE_USER_POOL_CLIENT_ID=XXXXXXXXXXXXXXXXXXXXXXXXXX
VITE_COGNITO_DOMAIN=domain.auth.us-east-1.amazoncognito.com
VITE_REDIRECT_URI=https://your-cloudfront-url/callback
```

### Configuración del Sistema (infra/config.json)

```json
{
  "region": "us-east-1",
  "stackName": "CHPresalesBotStack",
  "bedrockModelId": "anthropic.claude-3-5-sonnet-20241022-v2:0",
  "rag": {
    "topK": 5,
    "scoreThreshold": 0.65
  },
  "maxAnswerTokens": 2048,
  "enableWAF": true,
  "userGroups": ["AM", "Presales", "Admin"]
}
```

## 📊 Gestión de Contenido

### Estructura de la Base de Conocimiento

```
s3://knowledge-bucket/
├── faqs/               # Preguntas frecuentes en YAML
├── documents/          # PDFs y documentos técnicos
├── templates/          # Plantillas de SOW
└── policies/           # Políticas y exclusiones
```

### Cargar Contenido Nuevo

```bash
# Subir documento individual
aws s3 cp documento.pdf s3://BUCKET/documents/

# Sincronizar carpeta completa
aws s3 sync ./content-templates s3://BUCKET/ --delete

# Reindexar base de conocimiento (desde el panel admin)
curl -X POST https://API_URL/admin \
  -H "Authorization: Bearer TOKEN" \
  -d '{"action": "reindex"}'
```

## 🎯 Casos de Uso

### Para Account Managers
- Consultar paquetes de servicios y alcances
- Obtener estimaciones de horas por perfil
- Revisar exclusiones y políticas estándar
- Acceder a mejores prácticas de implementación

### Para Presales
- Administrar base de conocimiento
- Revisar logs de conversaciones
- Actualizar FAQs y documentación
- Analizar métricas de uso

### Para Administradores
- Gestionar usuarios y permisos
- Monitorear performance del sistema
- Configurar parámetros de IA
- Auditar accesos y uso

## 💰 Costos Estimados (USD/mes)

| Uso Mensual | Costo Aproximado | Desglose Principal |
|------------|------------------|-------------------|
| 100 chats | $5-10 | Bedrock: $3, Lambda: $1, Otros: $2 |
| 1,000 chats | $30-50 | Bedrock: $25, Lambda: $5, DynamoDB: $5 |
| 10,000 chats | $200-300 | Bedrock: $200, Lambda: $20, CloudFront: $10 |

## 🔒 Seguridad

- **Autenticación**: AWS Cognito con MFA opcional
- **Autorización**: Roles basados en grupos (RBAC)
- **Cifrado**: En reposo (S3, DynamoDB) y en tránsito (TLS)
- **WAF**: Protección contra ataques comunes
- **Auditoría**: Logs completos en CloudWatch
- **Secrets**: AWS Secrets Manager para claves sensibles
- **IAM**: Principio de menor privilegio

## 📈 Monitoreo y Métricas

### CloudWatch Dashboards

```bash
# Ver logs en tiempo real
aws logs tail /aws/lambda/CHPresalesBotStack-ChatFunction --follow

# Métricas de uso
aws cloudwatch get-metric-statistics \
  --namespace AWS/Lambda \
  --metric-name Invocations \
  --dimensions Name=FunctionName,Value=ChatFunction \
  --start-time 2025-01-01T00:00:00Z \
  --end-time 2025-01-02T00:00:00Z \
  --period 3600 \
  --statistics Sum
```

### Métricas Disponibles
- Total de interacciones
- Usuarios únicos
- Confianza promedio de respuestas
- Latencia por request
- Distribución horaria de uso
- Top preguntas frecuentes

## 🧪 Testing

```bash
# Tests unitarios
cd backend && npm test

# Tests de integración
cd tests && npm run integration

# Tests E2E
cd frontend && npm run test:e2e
```

## 🚢 CI/CD con GitHub Actions

El proyecto incluye workflows automatizados para:
- Linting y validación de código
- Tests automáticos en cada PR
- Deployment a staging en merge a develop
- Deployment a producción con tags

## 🐛 Troubleshooting

### Problemas Comunes

| Problema | Solución |
|----------|----------|
| Login falla | Verificar Cognito User Pool ID y Client ID |
| Chat no responde | Revisar logs de Lambda, verificar Bedrock está habilitado |
| No se cargan documentos | Verificar permisos S3 y formato de archivos |
| Errores de CORS | Validar configuración en API Gateway |

### Comandos de Diagnóstico

```bash
# Estado de los stacks
cdk list
aws cloudformation describe-stacks --stack-name CHPresalesBotStack

# Verificar Bedrock
aws bedrock list-foundation-models --region us-east-1

# Test de API
curl -X POST https://API_URL/chat \
  -H "Authorization: Bearer TOKEN" \
  -d '{"message": "test"}'
```

## 📝 Actualizaciones del Master Prompt

El prompt del sistema se actualiza automáticamente cuando se modifica `backend/functions/chat-agent.js`. Para actualizar:

1. Editar la constante `SYSTEM_PROMPT`
2. Hacer commit y push
3. Redesplegar Lambda: `cdk deploy CHPresalesBotStack`

## 🤝 Contribuir

1. Fork el repositorio
2. Crear rama feature: `git checkout -b feature/nueva-funcionalidad`
3. Commit cambios: `git commit -am 'Agregar nueva funcionalidad'`
4. Push a la rama: `git push origin feature/nueva-funcionalidad`
5. Crear Pull Request

## 📄 Licencia

MIT License - Ver [LICENSE](LICENSE) para más detalles.

## 👥 Equipo

- **Desarrollado por**: CloudHesive Engineering Team
- **Mantenido por**: DevOps & AI Team
- **Contacto**: presales-bot@cloudhesive.com

## 🔗 Enlaces Útiles

- [Documentación AWS Bedrock](https://docs.aws.amazon.com/bedrock/)
- [Claude 3.5 Sonnet](https://www.anthropic.com/claude)
- [AWS CDK Documentation](https://docs.aws.amazon.com/cdk/)
- [CloudHesive Website](https://www.cloudhesive.com)

---

**Última actualización**: Enero 2025 | **Versión**: 1.0.0