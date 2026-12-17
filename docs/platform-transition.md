# Observabilidade compartilhada

A stack compartilhada fica no repositório `oficina-fiap-observability`, disponível
no checkout irmão `../oficina-fiap-observability`. Grafana, Prometheus, Loki,
Alloy, Alertmanager e Blackbox são instalados por essa stack, em workloads
separados da API. As configurações, dashboards, regras e respectivas validações
de infraestrutura pertencem a esse repositório.

## Responsabilidades da API

Este repositório mantém:

- Instrumentação HTTP, endpoint `/metrics` e token dedicado `METRICS_TOKEN`.
- Logs JSON com correlação por `X-Request-Id` e métricas das integrações.
- Histórico de status e collectors de volume diário e duração das ordens.
- Build, testes, migrations, imagens Docker e deploy da API pelo workflow CD.
- Terraform do cluster em `infra/` e manifests da aplicação em `k8s/`.

`infra/monitoring.tf` permanece aqui porque configura o EBS CSI e suas permissões
no cluster gerenciado por este Terraform. O recurso é opt-in por
`enable_monitoring_storage`; ele não instala Grafana ou Prometheus. Não aplique
uma segunda definição desses recursos no repositório de observabilidade.

O teste SQL do histórico fica em `test/monitoring/history.test.cjs`. Execute
`npm run test:monitoring` para gerar o Prisma Client, compilar a API e validar
o histórico e os collectors em PostgreSQL isolado com PGlite.

## Conexão com a stack

No Kubernetes, a stack compartilhada cadastra a API e configura a coleta e os
dashboards. O Secret `oficina-api-secrets` precisa fornecer `METRICS_TOKEN`, e o
coletor precisa usar o mesmo valor. Esse token é independente do JWT de login.
CPU e memória do Kubernetes são coletados pela stack, além das métricas da API.

Para desenvolvimento com Compose, crie a rede externa `oficina-observability`
e acrescente `-f docker-compose.platform.yml` ao Compose da API. Esse override
somente conecta a aplicação à rede compartilhada com o alias `oficina-api`.
Configure `METRICS_TOKEN` na API e `OFICINA_API_METRICS_TOKEN` na stack com o mesmo
valor. Tokens de outras aplicações são independentes.

Consulte o README e `docs/guia-local-kind.md` do repositório de observabilidade
para subir a stack e validar os dashboards. O CI da API valida a aplicação;
o CI da observabilidade valida seus charts, regras e agentes.

## Escopo da separação

Esta separação não transfere a infraestrutura nem o deploy da API. O plano
histórico `plans/2026-12-08-plataforma-compartilhada.md` propôs uma migração mais
ampla; suas etapas de transferência de Terraform, manifests e publicação de
releases não representam o fluxo atual. O workflow CD continua publicando as
imagens e implantando a API no EKS após o CI. Não há alternância por
`API_PUBLISH_ENABLED` nem workflow de publicação para outro deploy.

A limpeza dos arquivos locais não aplica alterações na AWS ou no Kubernetes.
Instalações existentes e seus volumes precisam ser administrados pelo fluxo da
observabilidade; excluir arquivos do checkout não desinstala recursos.
