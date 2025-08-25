# Contributing to CloudHesive Presales Bot

First off, thank you for considering contributing to the CloudHesive Presales Bot! It's people like you that make this tool better for everyone.

## Code of Conduct

By participating in this project, you are expected to uphold our values:
- Be respectful and inclusive
- Welcome newcomers and help them get started
- Focus on constructive criticism
- Prioritize the project's best interests

## How Can I Contribute?

### Reporting Bugs

Before creating bug reports, please check existing issues to avoid duplicates. When creating a bug report, include:

- **Clear title and description**
- **Steps to reproduce**
- **Expected behavior**
- **Actual behavior**
- **Screenshots** (if applicable)
- **Environment details** (OS, Node version, AWS region)

### Suggesting Enhancements

Enhancement suggestions are tracked as GitHub issues. When suggesting an enhancement:

- **Use a clear title**
- **Provide a detailed description** of the proposed functionality
- **Explain why** this enhancement would be useful
- **List any alternatives** you've considered

### Pull Requests

1. **Fork the repo** and create your branch from `develop`
2. **Follow the coding standards** (see below)
3. **Write tests** for your changes
4. **Update documentation** as needed
5. **Ensure all tests pass**
6. **Submit the PR** with a clear description

## Development Setup

### Prerequisites

- Node.js 18+
- AWS CLI configured
- AWS CDK installed globally
- Git

### Local Development

1. Clone your fork:
```bash
git clone https://github.com/YOUR_USERNAME/CH-Presales-bot.git
cd CH-Presales-bot
```

2. Install dependencies:
```bash
# Backend dependencies
cd backend/layers/nodejs && npm install && cd ../../..

# Frontend dependencies
cd frontend && npm install && cd ..

# Infrastructure dependencies
cd infra && npm install && cd ..
```

3. Set up environment variables:
```bash
cd frontend
cp .env.example .env
# Edit .env with your development values
```

4. Run locally:
```bash
# Frontend
cd frontend && npm run dev

# Backend (requires AWS deployment first)
cd infra && cdk deploy
```

## Coding Standards

### JavaScript/TypeScript

- Use ES6+ features
- Follow ESLint configuration
- Use meaningful variable names
- Add JSDoc comments for functions
- Keep functions small and focused

### React

- Use functional components with hooks
- Follow component naming conventions (PascalCase)
- Keep components small and reusable
- Use prop-types or TypeScript interfaces
- Place styles in separate files

### Git Commit Messages

Follow the conventional commits specification:

- `feat:` New feature
- `fix:` Bug fix
- `docs:` Documentation changes
- `style:` Code style changes (formatting, semicolons, etc.)
- `refactor:` Code refactoring
- `test:` Adding or updating tests
- `chore:` Maintenance tasks

Example:
```
feat: add multi-language support for chat interface

- Added i18n configuration
- Created translation files for ES/EN
- Updated UI components to use translations
```

### Branch Naming

- `feature/description` - New features
- `fix/description` - Bug fixes
- `docs/description` - Documentation updates
- `refactor/description` - Code refactoring

## Testing

### Running Tests

```bash
# Frontend tests
cd frontend && npm test

# Backend tests (when available)
cd backend && npm test

# E2E tests
cd tests && npm run e2e
```

### Writing Tests

- Write unit tests for all utility functions
- Write integration tests for API endpoints
- Include edge cases and error scenarios
- Aim for >80% code coverage

## Documentation

- Update README.md if changing setup/deployment
- Update MASTER_PROMPT.md for AI behavior changes
- Add JSDoc comments for new functions
- Update API documentation for new endpoints

## Review Process

1. **Automated checks** run on all PRs
2. **Code review** by at least one maintainer
3. **Testing** in staging environment
4. **Approval and merge** to develop
5. **Release planning** for production

## Release Process

1. Features are merged to `develop`
2. When ready for release, `develop` is merged to `main`
3. Tags are created for versions (e.g., `v1.2.0`)
4. GitHub Actions automatically deploys to production

## Questions?

Feel free to:
- Open an issue for questions
- Contact the team at presales-bot@cloudhesive.com
- Join our Slack channel (for team members)

## Recognition

Contributors will be recognized in:
- The README.md file
- Release notes
- Our internal newsletter

Thank you for contributing to make CloudHesive Presales Bot better! 🎉