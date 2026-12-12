-- Hora estimada y hora real en que el pedido para recoger quedó listo.
ALTER TABLE "MarketplaceOrder" ADD COLUMN "readyBy" TIMESTAMP(3);
ALTER TABLE "MarketplaceOrder" ADD COLUMN "readyAt" TIMESTAMP(3);
