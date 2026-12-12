-- Permisos extra por usuario (se suman a los de sus roles).
ALTER TABLE "User" ADD COLUMN "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[];
