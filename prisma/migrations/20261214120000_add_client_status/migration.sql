-- Situação do cliente: só clientes ACTIVE podem abrir ordens de serviço.

-- CreateEnum
CREATE TYPE "ClientStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- AlterTable
ALTER TABLE "client" ADD COLUMN     "status" "ClientStatus" NOT NULL DEFAULT 'ACTIVE';
