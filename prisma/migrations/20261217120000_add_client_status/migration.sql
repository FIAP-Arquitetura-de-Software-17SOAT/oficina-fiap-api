-- Cliente inativo não recebe novas ordens de serviço. Clientes existentes
-- nascem ativos, preservando o comportamento atual.

-- CreateEnum
CREATE TYPE "ClientStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- AlterTable
ALTER TABLE "client" ADD COLUMN "status" "ClientStatus" NOT NULL DEFAULT 'ACTIVE';
