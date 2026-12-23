-- Roda UMA vez por servidor de banco, com um administrador, antes da primeira migração.
-- O compose.yaml e o CI executam este arquivo; em produção, troque as senhas.
-- app_migrator é dono das tabelas. app_runtime é a aplicação: sem BYPASSRLS e sem ser dono de nada.
CREATE ROLE app_migrator LOGIN PASSWORD 'app_migrator' CREATEDB NOSUPERUSER NOBYPASSRLS;
CREATE ROLE app_runtime LOGIN PASSWORD 'app_runtime' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
CREATE DATABASE app_dev OWNER app_migrator;
CREATE DATABASE app_test OWNER app_migrator;
