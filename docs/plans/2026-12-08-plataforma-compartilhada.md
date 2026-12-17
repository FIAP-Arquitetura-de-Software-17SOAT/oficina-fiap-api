# Plano: plataforma compartilhada de infraestrutura e observabilidade

Data: 2026-12-08. Status: planejamento; nenhuma extração ou alteração de recursos AWS executada.

## Objetivo

Extrair a infraestrutura AWS, os manifestos de implantação e a stack de
observabilidade para um repositório compartilhado. A Oficina será a primeira
aplicação consumidora. Adicionar uma segunda aplicação deve exigir cadastro de
seu workload e configuração de coleta, sem instalar outro Grafana, Prometheus ou Loki.

Nome proposto do novo repositório: `oficina-fiap-observability`, na organização atual.
O nome é uma proposta; a execução confirma destino e permissões antes de criar
ou publicar o repositório. Planejar não autoriza deploy, exclusão de arquivos
existentes, criação de recursos pagos ou alteração de state remoto.

## Evidências e limites da inspeção

- `infra/` já contém bootstrap do backend, VPC, EKS, RDS, ECR, IAM e GitHub OIDC.
- O backend principal usa a key `oficina-fiap/terraform.tfstate` com lockfile S3.
- `.github/workflows/cd.yml` publica runtime/migrator/seeder e aplica os overlays
  de `k8s/`, executando migrations antes do rollout da API.
- A role GitHub atual reúne publicação no ECR e acesso ao EKS; `infra/eks.tf`
  concede a ela cluster-admin. Não reutilizar essa autorização para toda aplicação.
- `monitoring/` e `docker-compose.monitoring.yml` foram preparados nesta tarefa.
  O chart contém seletores, URLs, dashboards e alertas específicos da Oficina.
- O trabalho da implementação está no working tree e ainda não deve ser tratado
  como uma release publicada. Preservar todas essas alterações durante a extração.
- Os defaults são dois nós `t3.small`; não há evidência de capacidade suficiente
  para toda a stack. Não prometer disponibilidade ou escalabilidade a partir
  apenas da separação dos repositórios.
- A inspeção foi local: existência e estado real de clusters, buckets, releases,
  domínio, certificados e configuração de SSO/SMTP precisam ser inventariados.

## Arquitetura e responsabilidades

Uma instalação por ambiente/cluster, inicialmente para a mesma equipe. Não
misturar dados de desenvolvimento e produção em uma única instalação sem
isolamento explícito. Não criar um cluster por aplicação.

| Responsabilidade                                | Repositório da API               | Repositório da plataforma                     |
| ----------------------------------------------- | -------------------------------- | --------------------------------------------- |
| NestJS, domínio e casos de uso                  | Mantém                           | Não importa código da API                     |
| Métricas HTTP e de negócio                      | Implementa e testa               | Descobre e coleta                             |
| Logs JSON e correlação                          | Produz                           | Coleta, armazena e disponibiliza              |
| Prisma/schema/migrations e seeds                | Mantém e empacota                | Executa a imagem versionada no deploy         |
| Dockerfile runtime/migrator/seeder              | Mantém                           | Consome imagens imutáveis                     |
| Compose da API e banco local                    | Mantém                           | Oferece stack local compartilhada opcional    |
| VPC, EKS, IAM, ECR, RDS e backend               | Consome contratos públicos       | Gerencia Terraform                            |
| Workloads e overlays implantados                | Propõe a versão da release       | Versiona e aplica manifests                   |
| Grafana, Prometheus, Loki, Alloy e Alertmanager | Não instala                      | Instala uma vez por ambiente                  |
| Dashboards/alertas da Oficina                   | Documenta semântica das métricas | Versiona em diretório específico da aplicação |
| HTTPS, OAuth GitHub, retenção, coleta e RBAC    | Não administra                   | Administra                                    |

RDS e ECR da Oficina continuam específicos dessa aplicação, embora seu
provisionamento seja centralizado. Compartilhar plataforma não significa
compartilhar schema de banco, usuários ou credenciais entre aplicações.

Estrutura proposta:

```text
oficina-fiap-observability/
  terraform/
    bootstrap/                  # backend existente, com ownership preservado
    environments/shared/        # root atual transferido sem renomear recursos
    modules/                    # novas abstrações, após a transferência estável
  clusters/
    <ambiente>/
      platform/                 # storage, namespaces, políticas, RBAC
      observability/            # releases Helm e valores do ambiente
      applications/
        oficina-api/            # app/jobs/overlays atualmente em k8s/
  observability/
    charts/shared/              # chart-base extraído do atual
    applications/oficina-api/   # dashboard, regras, monitor e probes da Oficina
    local/                      # Compose, configuração e instruções locais
  contracts/
    application.schema.json     # contrato de onboarding e release
    applications/oficina-api.yaml
  tests/
  docs/runbooks/
  .github/workflows/
```

`shared` identifica o root transferido, não um novo ambiente AWS. O nome do
ambiente real deve vir do inventário. Novos ambientes recebem state e configuração
próprios. Não renomear cluster, VPC, banco, buckets ou releases para combinar com
o nome do repositório.

## Contrato de integração das aplicações

Definir e validar um cadastro contendo: nome do serviço, ambiente, cluster,
namespace, labels Kubernetes, porta HTTP, caminho de métricas, referência ao
Secret de scrape, paths de liveness/readiness, owner, grupo de alertas e imagens.
O contrato contém referências a Secrets, nunca seus valores.

- Usar labels estáveis `service`, `environment`, `cluster`, `namespace` e `pod`.
  Normalizá-las na coleta; inicialmente preservar os nomes `oficina_*` já
  implementados para não misturar migração de ownership com quebra de métricas.
- Adotar `ServiceMonitor`/`PodMonitor` e recursos de probe por aplicação. O
  Prometheus compartilhado seleciona somente cadastros/namespaces habilitados.
  Os seletores do Prometheus e dos monitors devem ser testados juntos.
- Manter token de scrape independente por aplicação e cópia controlada do
  Secret onde o monitor exige. Documentar rotação coordenada API/coletor.
- Generalizar o Alloy atual: descobrir os workloads habilitados, aplicar labels
  de ambiente/serviço e coletar somente containers autorizados. Não manter um
  filtro global fixo `namespace=oficina` ou `app=oficina-api`.
- Preservar correlação como campo do log, sem transformar request IDs ou IDs de
  ordens/clientes em labels de métricas ou de streams Loki.
- Dashboards técnicos compartilhados recebem filtros de ambiente/serviço;
  indicadores de ordens permanecem em dashboard específico da Oficina.
- Toda consulta/regra precisa filtrar o serviço e ambiente corretos. As gauges
  de negócio compartilhadas entre réplicas continuam usando agregação `max` no
  escopo do serviço, evitando duplicar volume e médias.
- A política de alertas define owner e receiver por serviço; não enviar todos
  os alertas de futuras aplicações para os quatro destinatários da Oficina.
- Os cinco usuários GitHub atuais permanecem autorizados inicialmente. Viewer
  em Grafana OSS pode consultar dados de sua organização: a solução inicial é
  para a mesma equipe confiável, não isolamento forte entre equipes distintas.

## Fluxo de entrega

```text
API: CI aprovada → imagens runtime/migrator/seeder no ECR por digest
  → PR de promoção no repositório da plataforma
  → validação/revisão da promoção
  → job de migration/seed da release → rollout → smoke e verificação da coleta

Plataforma: PR de infraestrutura → validações + terraform plan quando necessário
  → revisão → apply autorizado → instalação/atualização dos componentes compartilhados
```

Começar com GitHub Actions + Helm/Kustomize existentes. GitOps com Argo CD/Flux
não é requisito desta migração; poderá ser uma evolução independente.

- A API publica imagens e uma proposta de versão. Não escreve diretamente na
  branch protegida da plataforma e não precisa de acesso Kubernetes.
- Usar GitHub App com instalação restrita para criar/atualizar o PR no outro
  repositório, sem PAT pessoal amplo. Se essa integração ainda não estiver
  disponível, a promoção pode ser manual mantendo o mesmo contrato.
- Capturar os três digests da mesma CI/SHA; validar repositórios ECR permitidos,
  formato do digest e origem da release. Não usar `latest` nem executar scripts
  arbitrários enviados pelo repositório consumidor.
- Serializar deploys por aplicação e ambiente. Migrations usam imagem e nome de
  Job por release; não apagar um Job que outra implantação ainda esteja executando.
- A plataforma aplica workloads diretamente. A divisão em workflows separados
  impede que uma alteração de imagem execute Terraform ou reinstale a stack.
- Manter seed idempotente atual no primeiro corte. Reavaliar sua execução a
  cada release separadamente, sem alterar esse comportamento durante a extração.
- Separar roles: publisher da API (ECR), deployer de aplicação (namespace e
  recursos necessários), operador da observabilidade (permissões de cluster
  necessárias) e administrador Terraform (infraestrutura). Policies de escopo
  cluster, como CRDs e StorageClass, não pertencem ao deployer de aplicação.
- Revisar OIDC para o novo repositório: os subjects imutáveis atuais incluem IDs
  do repositório da API e não podem ser copiados como identidade da plataforma.
  Se workflows usarem GitHub Environments, ajustar o subject correspondente.
- Workflows de PRs não confiáveis validam arquivos sem credenciais AWS. Plan/apply
  e deploy executam somente em contextos confiáveis com permissões delimitadas.

## Etapas de implementação

### 1. Inventário e preparação do corte

1. Identificar repositório destino, ambiente AWS real, dono operacional e revisores.
2. Listar backend/bucket/key/workspace, recursos gerenciados e eventuais releases
   já instaladas. Distinguir infraestrutura existente de código ainda não aplicado.
3. Preservar o trabalho atual em commits revisáveis; não limpar o working tree.
4. Registrar matriz de arquivos origem/destino e comandos dos dois pipelines.
5. Guardar backup protegido do state e referência da release atual, sem publicar
   state, tfvars preenchidos ou Secrets em Git/artefatos acessíveis à equipe inteira.

Saída: inventário, ownership, destino e checklist de migração revisáveis.

### 2. Extrair Terraform sem recriar infraestrutura

1. Copiar `infra/`, incluindo bootstrap, testes, provider locks e documentação,
   mantendo os endereços Terraform e a configuração do backend existentes.
2. Inicializar o novo checkout contra o mesmo backend/workspace após verificar
   o contexto. Mudar a pasta/repositório não justifica criar outro state vazio.
3. Executar validate e plan. Para a transferência pura, exigir zero alterações
   em recursos. Investigar drift anterior separadamente; não aceitá-lo implicitamente.
4. Manter apenas um workflow responsável por apply desse root, com lock e
   serialização. O lockfile não impede dois pipelines de alternarem ownership.
5. Só depois da transferência estável criar as roles e permissões novas, em um
   plano separado que mostre exatamente as alterações esperadas.
6. Não dividir states nem modularizar recursos existentes nesse mesmo corte.
   Se isso for necessário depois, tratar `moved`/import/removed e dependências
   como migração própria, com plano e validação de ausência de destruição.

Saída: plataforma responsável pela infraestrutura existente; nenhuma recriação
de VPC, EKS, RDS, ECR ou backend causada pela extração.

### 3. Extrair e generalizar observabilidade

1. Transferir o chart e `Chart.lock`, valores, dashboards, regras, exemplos de
   Secrets e runbooks de `monitoring/` para a plataforma.
2. Separar valores da plataforma, valores de ambiente e recursos da Oficina.
   Parametrizar URLs, namespace, release, serviço, receivers e labels de coleta.
3. Substituir o scrape específico da API por monitors/probes cadastráveis e
   configurar seleção explícita por labels/namespaces.
4. Generalizar coleta de logs e dashboards técnicos; manter a semântica de
   negócio implementada, incluindo fuso, histórico e agregação entre réplicas.
5. Preservar retenção de 15 dias para métricas e 7 dias para logs, HTTPS, OAuth
   GitHub e receivers já definidos para a Oficina.
6. Separar configuração de OAuth/SMTP dos contratos das aplicações e documentar
   referências de Secrets e rotação; nenhum valor sensível é transferido por Git.
7. Reutilizar volumes/releases existentes se houver instalação real; não
   renomear release, namespace ou PVCs sem avaliar migração e acesso aos dados.
8. Revisar capacidade, requests/limits e armazenamento antes do deploy. A primeira
   versão pode continuar single-instance e em EBS, com essa limitação documentada.

Saída: uma stack apta a receber mais de um serviço sem instalar componentes novos.

### 4. Transferir workloads e CI/CD

1. Transferir `k8s/` para o diretório da Oficina na plataforma, preservando a base,
   probes, HPA, hardening, ConfigMaps, Secrets e ordem de migrations/rollout.
2. Criar validação do contrato e um workflow de deploy por aplicação/ambiente,
   aceitando somente as imagens imutáveis validadas pela promoção.
3. Separar o CD atual: API mantém build/push; deploy passa à plataforma. Migrar
   configurações AWS/GitHub de forma controlada, sem copiar credenciais pessoais.
4. Provar publicação, promoção e renderização antes de desabilitar o CD antigo.
5. No corte, pausar a promoção/deploy antiga, confirmar ausência de execução em
   andamento e ativar o novo deploy. Nunca deixar dois writers aplicando a API.
6. Depois de validar a nova entrega, remover acesso EKS/cluster-admin do publisher
   da API e desabilitar definitivamente o trecho antigo de aplicação dos manifests.

Saída: release de API não altera infraestrutura nem instala observabilidade.

### 5. Ajustar o repositório consumidor

1. Manter `src/shared/infrastructure/monitoring`, instrumentação das integrações,
   logs/correlação, collector da OS, schema, migration, Dockerfile e testes da API.
2. Retirar chart/instalação de monitoramento e Terraform somente depois de o
   destino estar versionado e os pipelines de substituição estarem validados.
3. Transferir validações Helm/promtool/Terraform para o CI da plataforma. Manter
   na API build, lint, testes unitários/E2E/SQL e validação das migrations.
4. Manter Compose da API/banco. Mover a stack local compartilhada para a plataforma;
   documentar rede Docker externa opt-in e aliases por serviço para conectá-la
   a projetos Compose distintos. Não exigir clone da plataforma para `npm test`.
5. Atualizar README e documentação de Kubernetes/infra com links e contratos,
   removendo instruções conflitantes de ownership/deploy.

Saída: API sem dependência de instalação própria de Prometheus/Grafana/Loki.

### 6. Demonstrar compartilhamento e preparar expansão

1. Cadastrar um serviço mínimo de demonstração, com namespace/labels e Secret
   próprios, sem reutilizar banco ou credenciais da Oficina.
2. Mostrar métricas e logs dos dois serviços na mesma stack e filtros por serviço.
3. Demonstrar que falhas do serviço de teste não aparecem no dashboard de negócio
   nem nos alertas específicos da Oficina.
4. Confirmar ausência de segunda release de Grafana/Prometheus/Loki, de coleta
   duplicada e de soma duplicada dos indicadores da Oficina.
5. Registrar capacidade observada e limites. HA, armazenamento Loki em S3,
   retenção longa e separação forte entre equipes exigem decisões próprias.

## Verificação obrigatória da implementação

API, após a extração:

```powershell
npm ci
npm run build
npm test -- --runInBand
npm run test:e2e
npm run test:monitoring
npx prisma validate
```

O CI com PostgreSQL continua executando `npm run test:e2e:db -- --forceExit`
e a migration completa. O teste PGlite é complementar ao banco usado pela API.

Plataforma, nos diretórios finais correspondentes:

```text
terraform fmt -check -recursive
terraform init -backend=false
terraform validate
helm dependency build <chart compartilhado>
helm lint <chart compartilhado>
helm template <release> <chart> --namespace monitoring -f <valores do ambiente>
kubectl kustomize <overlay da aplicação>
docker compose -f <compose compartilhado> config --quiet
promtool check rules <regras>
amtool check-config <configuração renderizada de Alertmanager>
alloy validate <configuração renderizada do coletor>
```

Valores sensíveis usados nesses checks vêm de fixtures ou Secrets, sem impressão
em logs. Usar Terraform plan contra o backend real somente em contexto autorizado.
Não executar `terraform test` indiscriminadamente: inspecionar antes se cada teste
é somente plan/mock ou se cria infraestrutura. Registrar comandos e resultados
reais, distinguindo renderização, testes isolados e validação operacional.

Testes de contrato devem verificar descoberta das duas aplicações, isolamento
dos selectors e receivers, schema dos manifests de promoção, digests válidos,
ausência de Secrets inline, consultas dos dashboards e compatibilidade dos labels.
Testes de alertas precisam distinguir 4xx de falhas técnicas, integração de cada
serviço e o intervalo de indisponibilidade configurado.

## Critérios de conclusão

- [ ] Plataforma e API têm responsabilidades documentadas e ownership único.
- [ ] Uma única stack coleta Oficina e um segundo serviço de demonstração.
- [ ] Infraestrutura existente foi preservada, ou foi documentado que ainda não existia.
- [ ] Nenhum recurso foi recriado apenas pela mudança de repositório.
- [ ] API publica imagens sem permissão administrativa no cluster.
- [ ] Plataforma promove release, aplica migration e aguarda rollout com sucesso.
- [ ] Endpoint e contratos públicos da API permanecem compatíveis.
- [ ] SSO aceita as cinco contas definidas e rejeita conta fora da lista.
- [ ] HTTPS, persistência, retenção, logs correlacionados e dashboards são verificados.
- [ ] Falhas controladas geram alertas aos destinatários corretos e recuperação é observada.
- [ ] CPU/memória mostram os workloads no cluster real, sem alegar que Compose os valida.
- [ ] Nenhum pipeline antigo compete por Terraform ou deploy de workloads.
- [ ] A instalação do segundo serviço não exige credenciais da Oficina nem outra stack.

## Rollback e pontos de parada

- Não remover os diretórios antigos até validar ownership e pipeline novos.
- Se o primeiro plan no destino propuser destruição/substituição inesperada,
  interromper a transferência; corrigir backend, variáveis e endereços antes de apply.
- Se o novo deploy falhar, pausar seu workflow antes de reativar o antigo.
  Restaurar o digest anterior da API; migrations continuam aditivas/compatíveis.
- Se houver mudança de IAM já aplicada, restaurar somente as permissões
  necessárias ao caminho de rollback; não ampliar trust para qualquer repositório.
- Não apagar state, PVCs, namespaces ou histórico da OS para desfazer a extração.
- Domínio/ACM, OAuth GitHub, SMTP, GitHub App e capacidade do cluster são gates
  operacionais de publicação, não motivos para bloquear a preparação dos arquivos.

## Entregas sugeridas em PRs

1. Plataforma: bootstrap do repositório e cópia fiel de Terraform, com inventário.
2. Plataforma: stack compartilhada, contrato de onboarding e testes para dois serviços.
3. Plataforma: workloads da Oficina e pipeline de promoção/deploy.
4. API: publicação de releases e integração com o contrato da plataforma.
5. Corte coordenado de ownership e permissões, com evidências operacionais.
6. Limpeza dos arquivos duplicados e documentação dos dois repositórios.

As descrições dos PRs na API devem seguir `.github/pull_request_template.md`.
O repositório da plataforma recebe template equivalente. Não publicar esses PRs
como parte desta tarefa de planejamento.

## Referências

- [Terraform: configuração do backend](https://developer.hashicorp.com/terraform/language/backend)
- [Terraform: movimentação de endereços no state](https://developer.hashicorp.com/terraform/cli/state/move)
- [Prometheus Operator: seleção de monitors e namespaces](https://prometheus-operator.dev/docs/platform/troubleshooting/)
