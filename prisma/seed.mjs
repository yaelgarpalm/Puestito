// Seed — Mercado Puestito Central (datos de DEMOSTRACIÓN)
// Todos los pagos simulados usan provider=DEMO / isDemo=true.
// NUNCA simula confirmaciones bancarias reales.
import { PrismaClient, Prisma, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const PASS = await bcrypt.hash("Puestito2024!", 10);
const DEMO_PASS = await bcrypt.hash("Demo2024!", 10);

// Genera una CLABE de prueba con dígito verificador válido (banco 002 BBVA formato)
function fakeClabe(account12) {
  const base = "002" + "000" + account12.padStart(12, "0");
  const digits = base.split("").map(Number);
  const sum = digits.reduce((acc, d, i) => {
    const v = d * [3, 7, 1][i % 3];
    return acc + (v % 10) + Math.floor(v / 10);
  }, 0);
  return base + String((10 - (sum % 10)) % 10);
}

async function main() {
  console.log("Sembrando Mercado Puestito Central…");

  // ─── Organización y mercado ───
  const org = await prisma.organization.upsert({
    where: { slug: "comerciantes-unidos" },
    update: {},
    create: {
      name: "Comerciantes Unidos",
      slug: "comerciantes-unidos",
      description: "Asociación de comerciantes del Mercado Puestito Central",
    },
  });

  const market = await prisma.market.upsert({
    where: { id: "seed-market-central" },
    update: {},
    create: {
      id: "seed-market-central",
      organizationId: org.id,
      name: "Mercado Puestito Central",
      description: "Mercado de demostración con frutas, verduras, abarrotes y comida",
      address: "Av. de los Mercados 123, CDMX",
      latitude: 19.4326,
      longitude: -99.1332,
      hours: {
        mon: { open: "07:00", close: "18:00" },
        tue: { open: "07:00", close: "18:00" },
        wed: { open: "07:00", close: "18:00" },
        thu: { open: "07:00", close: "18:00" },
        fri: { open: "07:00", close: "18:00" },
        sat: { open: "07:00", close: "14:00" },
      },
    },
  });

  // ─── Usuarios ───
  async function user(email, name, role, extra = {}) {
    const u = await prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, name, passwordHash: PASS, ...extra },
    });
    await prisma.userRole.upsert({
      where: { userId_role: { userId: u.id, role } },
      update: {},
      create: { userId: u.id, role },
    });
    return u;
  }

  const admin = await user("admin@puestito.mx", "Admin Puestito", Role.SUPER_ADMIN);
  await prisma.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: org.id, userId: admin.id } },
    update: {},
    create: { organizationId: org.id, userId: admin.id, role: Role.ORGANIZATION_ADMIN },
  });

  const supervisors = [];
  for (let i = 1; i <= 2; i++) {
    const s = await user(`supervisor${i}@demo.puestito`, `Supervisor ${i}`, Role.MARKET_SUPERVISOR);
    supervisors.push(s);
    await prisma.marketMember.upsert({
      where: { marketId_userId: { marketId: market.id, userId: s.id } },
      update: {},
      create: { marketId: market.id, userId: s.id, role: Role.MARKET_SUPERVISOR },
    });
  }

  const analysts = await user("analista@demo.puestito", "Analista Demo", Role.ANALYST);
  await prisma.marketMember.upsert({
    where: { marketId_userId: { marketId: market.id, userId: analysts.id } },
    update: {},
    create: { marketId: market.id, userId: analysts.id, role: Role.ANALYST },
  });

  // ─── Categorías del mercado ───
  const catDefs = [
    ["Frutas y Verduras", "frutas-verduras"],
    ["Abarrotes", "abarrotes"],
    ["Comida", "comida"],
    ["Bebidas", "bebidas"],
    ["Hogar y Limpieza", "hogar"],
  ];
  const cats = {};
  for (const [name, slug] of catDefs) {
    cats[slug] = await prisma.marketCategory.upsert({
      where: { marketId_slug: { marketId: market.id, slug } },
      update: {},
      create: { marketId: market.id, name, slug },
    });
  }

  // ─── Puestos y comerciantes ───
  // Coordenadas de puestos alrededor del mercado (para mapa y croquis)
  const stallDefs = [
    { number: "1", name: "Frutas Selectas", cat: "frutas-verduras", zone: "Pasillo A", promotion: "2x1 en aguacate hoy", lat: 19.43275, lng: -99.13305 },
    { number: "2", name: "Verdulería El Huerto", cat: "frutas-verduras", zone: "Pasillo A", promotion: null, lat: 19.43270, lng: -99.13335 },
    { number: "3", name: "Abarrotes Doña Mari", cat: "abarrotes", zone: "Pasillo B", promotion: "Descuento en tortillas", lat: 19.43245, lng: -99.13305 },
    { number: "4", name: "Comida corrida El Sabor", cat: "comida", zone: "Pasillo B", promotion: "Agua de sabor a $10", lat: 19.43240, lng: -99.13335 },
    { number: "5", name: "Bebidas y Refrescos", cat: "bebidas", zone: "Pasillo C", promotion: null, lat: 19.43215, lng: -99.13320 },
  ];

  const productsByCat = {
    "frutas-verduras": [
      ["Jitomate", 22, "KILOGRAM"], ["Cebolla", 18, "KILOGRAM"], ["Papa", 16, "KILOGRAM"],
      ["Aguacate", 45, "PIECE"], ["Limón", 25, "KILOGRAM"], ["Naranja", 20, "KILOGRAM"],
      ["Plátano", 15, "KILOGRAM"], ["Chile serrano", 30, "KILOGRAM"], ["Cilantro", 8, "PACKAGE"],
      ["Elote", 12, "PIECE"],
    ],
    abarrotes: [
      ["Arroz 1kg", 28, "PACKAGE"], ["Frijol negro 1kg", 32, "PACKAGE"], ["Azúcar 1kg", 26, "PACKAGE"],
      ["Aceite 1L", 38, "PACKAGE"], ["Tortilla de maíz kg", 24, "KILOGRAM"], ["Sal kg", 14, "KILOGRAM"],
      ["Café 250g", 55, "PACKAGE"], ["Atún en lata", 18, "PIECE"], ["Leche entera L", 32, "PIECE"],
      ["Huevo (docena)", 48, "BOX"],
    ],
    comida: [
      ["Taco al pastor", 15, "PIECE"], ["Quesadilla", 25, "PIECE"], ["Tamales", 20, "PIECE"],
      ["Pozole", 30, "PIECE"], ["Menudo", 35, "PIECE"], ["Agua de jamaica", 15, "PIECE"],
      ["Café americano", 20, "PIECE"], ["Horchata", 25, "PIECE"], ["Enchiladas", 45, "PIECE"],
      ["Torta ahogada", 40, "PIECE"],
    ],
    bebidas: [
      ["Coca-Cola 600ml", 22, "PIECE"], ["Agua embotellada", 15, "PIECE"], ["Jugo de naranja", 30, "PIECE"],
      ["Refresco de cola", 18, "PIECE"], ["Cerveza", 28, "PIECE"], ["Vino tinto", 85, "PIECE"],
      ["Botella de agua 1L", 20, "PIECE"], ["Gatorade", 28, "PIECE"], ["Jarritos mandarina", 22, "PIECE"],
      ["Agua de coco", 25, "PIECE"],
    ],
    hogar: [
      ["Detergente 1L", 45, "PIECE"], ["Cloro 1L", 18, "PIECE"], ["Jabón de trastes", 25, "PIECE"],
      ["Papel higiénico 4pzas", 55, "PACKAGE"], ["Toallas de papel", 48, "PACKAGE"],
      ["Fibra para trapear", 20, "PIECE"], ["Guantes de látex", 35, "PACKAGE"], ["Escoba", 65, "PIECE"],
      ["Trapeador", 75, "PIECE"], ["Cloro gel", 30, "PIECE"],
    ],
  };

  // Precios de promoción demo por nombre de producto
  const PRODUCT_PROMOS = {
    "Aguacate": 38,
    "Tortilla de maíz kg": 19,
    "Coca-Cola 600ml": 18,
    "Agua de jamaica": 10,
    "Jitomate": 19,
  };

  const stallIds = [];
  for (let i = 0; i < stallDefs.length; i++) {
    const d = stallDefs[i];
    const merchantUser = await prisma.user.upsert({
      where: { email: `comerciante${i + 1}@demo.puestito` },
      update: {},
      create: {
        email: `comerciante${i + 1}@demo.puestito`,
        name: `Comerciante ${i + 1} (${d.name})`,
        passwordHash: DEMO_PASS,
        phone: `55500000${String(i + 1).padStart(2, "0")}`,
      },
    });
    await prisma.userRole.upsert({
      where: { userId_role: { userId: merchantUser.id, role: Role.MERCHANT } },
      update: {},
      create: { userId: merchantUser.id, role: Role.MERCHANT },
    });

    const stall = await prisma.stall.upsert({
      where: { marketId_number: { marketId: market.id, number: d.number } },
      update: {
        zone: d.zone,
        latitude: new Prisma.Decimal(d.lat),
        longitude: new Prisma.Decimal(d.lng),
        promotion: d.promotion,
      },
      create: {
        marketId: market.id,
        categoryId: cats[d.cat].id,
        number: d.number,
        name: d.name,
        status: "ACTIVE",
        zone: d.zone,
        latitude: new Prisma.Decimal(d.lat),
        longitude: new Prisma.Decimal(d.lng),
        promotion: d.promotion,
      },
    });
    stallIds.push(stall.id);

    await prisma.stallMember.upsert({
      where: { stallId_userId: { stallId: stall.id, userId: merchantUser.id } },
      update: {},
      create: { stallId: stall.id, userId: merchantUser.id, role: Role.MERCHANT },
    });

    await prisma.merchant.upsert({
      where: { stallId: stall.id },
      update: {},
      create: { stallId: stall.id, userId: merchantUser.id, legalName: d.name },
    });

    // Cuenta bancaria DEMO (CLABE de prueba, provider DEMO — nunca real)
    const clabe = fakeClabe(`100000000${i + 1}`);
    const merchantRow = await prisma.merchant.findUnique({ where: { stallId: stall.id } });
    const existingBa = await prisma.merchantBankAccount.findFirst({ where: { merchantId: merchantRow.id } });
    if (!existingBa) {
      await prisma.merchantBankAccount.create({
        data: {
          merchantId: merchantRow.id,
        peyAccountId: null,
        bankName: "Banco Demo (CLABE de prueba)",
        clabeLast4: clabe.slice(-4),
        clabeEncrypted: clabe,
        holderName: `Comerciante ${i + 1}`,
        entity: "PERSON",
        codiStatus: "ACTIVE",
        isDefault: true,
        },
      });
    }

    // Productos del puesto (la categoría principal + algo de hogar para variedad)
    const catList = [d.cat];
    if (i % 2 === 0) catList.push("hogar");
    let pIdx = 0;
    for (const catSlug of catList) {
      for (const [name, price, unit] of productsByCat[catSlug].slice(0, catSlug === d.cat ? 6 : 2)) {
        const existing = await prisma.product.findFirst({
          where: { stallId: stall.id, name },
        });
        if (existing) {
          if (PRODUCT_PROMOS[name]) {
            await prisma.product.update({
              where: { id: existing.id },
              data: { promoPrice: new Prisma.Decimal(PRODUCT_PROMOS[name]) },
            });
          }
          continue;
        }
        const product = await prisma.product.create({
          data: {
            stallId: stall.id,
            categoryId: cats[catSlug].id,
            name,
            price: new Prisma.Decimal(price),
            promoPrice: PRODUCT_PROMOS[name] ? new Prisma.Decimal(PRODUCT_PROMOS[name]) : null,
            unit,
            status: "ACTIVE",
            isFavorite: pIdx === 0,
          },
        });
        const stock = Math.floor(Math.random() * 80) + 10;
        const inv = await prisma.inventory.create({
          data: { productId: product.id, quantity: new Prisma.Decimal(stock) },
        });
        await prisma.inventoryMovement.create({
          data: { inventoryId: inv.id, type: "ENTRY", quantity: new Prisma.Decimal(stock), reason: "Stock inicial (demo)" },
        });
        pIdx++;
      }
    }

    // Caja registradora + sesión de hoy
    const reg = await prisma.cashRegister.upsert({
      where: { id: `seed-reg-${stall.id}` },
      update: {},
      create: { id: `seed-reg-${stall.id}`, stallId: stall.id, name: "Caja principal" },
    });
    const today = new Date();
    today.setHours(8, 0, 0, 0);
    const session = await prisma.cashSession.create({
      data: {
        cashRegisterId: reg.id,
        stallId: stall.id,
        openedById: merchantUser.id,
        status: "OPEN",
        openingFloat: new Prisma.Decimal(200),
        openedAt: today,
      },
    });

    // ─── Ventas históricas demo (7 días) ───
    const products = await prisma.product.findMany({ where: { stallId: stall.id, status: "ACTIVE" } });
    if (products.length === 0) continue;
    for (let day = 0; day < 7; day++) {
      const date = new Date();
      date.setDate(date.getDate() - day);
      date.setHours(9 + Math.floor(Math.random() * 8), Math.floor(Math.random() * 60), 0, 0);
      const numSales = 2 + Math.floor(Math.random() * 5);
      for (let s = 0; s < numSales; s++) {
        const nItems = 1 + Math.floor(Math.random() * 3);
        const chosen = [...products].sort(() => Math.random() - 0.5).slice(0, nItems);
        const items = chosen.map((p) => {
          const qty = 1 + Math.floor(Math.random() * 3);
          const up = Number(p.price);
          return { productId: p.id, name: p.name, quantity: qty, unitPrice: up, total: qty * up };
        });
        const total = items.reduce((a, i) => a + i.total, 0);
        const method = Math.random() < 0.6 ? "CODI" : Math.random() < 0.8 ? "CASH" : "MIXED";
        const paidAt = new Date(date.getTime() + s * 3600_000);

        const sale = await prisma.sale.create({
          data: {
            marketId: market.id,
            stallId: stall.id,
            merchantId: merchantUser.id,
            number: `DEMO-${day}-${stall.number}-${s}`,
            status: "PAID",
            subtotal: new Prisma.Decimal(total),
            total: new Prisma.Decimal(total),
            isDemo: true,
            createdAt: paidAt,
            items: {
              create: items.map((i) => ({
                productId: i.productId, name: i.name,
                quantity: new Prisma.Decimal(i.quantity), unitPrice: new Prisma.Decimal(i.unitPrice),
                total: new Prisma.Decimal(i.total),
              })),
            },
          },
        });
        // Pagos demo confirmados
        if (method === "MIXED") {
          const cash = Math.round(total / 2 * 100) / 100;
          await prisma.payment.create({
            data: { saleId: sale.id, stallId: stall.id, method: "CASH", provider: "DEMO", status: "CONFIRMED", amount: new Prisma.Decimal(cash), paidAt, isDemo: true },
          });
          await prisma.payment.create({
            data: { saleId: sale.id, stallId: stall.id, method: "CODI", provider: "DEMO", status: "CONFIRMED", amount: new Prisma.Decimal(total - cash), paidAt, isDemo: true, externalId: `DEMO-${sale.id}-codi` },
          });
        } else {
          await prisma.payment.create({
            data: {
              saleId: sale.id, stallId: stall.id,
              method: method === "CODI" ? "CODI" : "CASH",
              provider: "DEMO", status: "CONFIRMED",
              amount: new Prisma.Decimal(total), paidAt, isDemo: true,
              externalId: method === "CODI" ? `DEMO-${sale.id}` : undefined,
            },
          });
        }
        // Descontar inventario demo
        for (const it of items) {
          const inv = await prisma.inventory.findUnique({ where: { productId: it.productId } });
          if (inv && Number(inv.quantity) >= it.quantity) {
            await prisma.inventory.update({ where: { id: inv.id }, data: { quantity: { decrement: it.quantity } } });
            await prisma.inventoryMovement.create({
              data: { inventoryId: inv.id, type: "SALE", quantity: new Prisma.Decimal(-it.quantity), reason: `Venta demo ${sale.number}`, saleId: sale.id },
            });
          }
        }
        // Movimiento de caja (solo ventas de hoy pertenecen a la sesión abierta)
        if (day === 0) {
          await prisma.cashMovement.create({
            data: { cashSessionId: session.id, saleId: sale.id, type: "SALE", amount: new Prisma.Decimal(total), method: method === "CODI" ? "CODI" : method === "MIXED" ? "MIXED" : "CASH", description: `Venta demo ${sale.number}` },
          });
        }
      }
    }
  }

  // ─── Calificaciones demo de puestos ───
  const reviewPool = [
    { rating: 5, comment: "Buena calidad y precios justos.", name: "María G." },
    { rating: 4, comment: "Encuentro todo fresco, a veces se agota temprano.", name: "José L." },
    { rating: 5, comment: "El puesto tiene las mejores frutas del mercado.", name: "Ana P." },
    { rating: 4, comment: "Atención amable, buena variedad.", name: "Carmen R." },
    { rating: 3, comment: "Precios un poco altos pero la calidad sí vale la pena.", name: "Luis M." },
    { rating: 5, comment: "Vuelvo cada semana, nunca me fallan.", name: "Rosa T." },
  ];
  for (let i = 0; i < stallDefs.length; i++) {
    const sid = stallIds[i];
    const existing = await prisma.stallReview.count({ where: { stallId: sid } });
    if (existing > 0) continue;
    const n = 2 + (i % 3);
    for (let r = 0; r < n; r++) {
      const rev = reviewPool[(i * 2 + r) % reviewPool.length];
      const daysAgo = r * 3 + i;
      await prisma.stallReview.create({
        data: {
          stallId: sid,
          rating: rev.rating,
          comment: rev.comment,
          authorName: rev.name,
          createdAt: new Date(Date.now() - daysAgo * 86400_000),
        },
      });
    }
  }

  // ─── Usuarios de prueba por rol (multi-tenant sobre membresías) ───
  // SUPERADMIN → SUPER_ADMIN · MARKET_ADMIN → MARKET_ADMIN · STALL_ADMIN → MERCHANT · STAFF → CASHIER
  const firstStall = await prisma.stall.findFirst({ where: { marketId: market.id }, orderBy: { number: "asc" } });

  await user("yael@puestito.mx", "Yael (Superadmin)", Role.SUPER_ADMIN);

  const marketAdmin = await user("admin.mercado@puestito.mx", "Admin del mercado", Role.MARKET_ADMIN);
  await prisma.marketMember.upsert({
    where: { marketId_userId: { marketId: market.id, userId: marketAdmin.id } },
    update: { role: Role.MARKET_ADMIN },
    create: { marketId: market.id, userId: marketAdmin.id, role: Role.MARKET_ADMIN },
  });

  if (firstStall) {
    const stallAdmin = await user("vendedor@puestito.mx", "Vendedor de prueba", Role.MERCHANT);
    await prisma.stallMember.upsert({
      where: { stallId_userId: { stallId: firstStall.id, userId: stallAdmin.id } },
      update: { role: Role.MERCHANT },
      create: { stallId: firstStall.id, userId: stallAdmin.id, role: Role.MERCHANT },
    });

    const staff = await user("empleado@puestito.mx", "Empleado de prueba", Role.CASHIER, { permissions: ["sale:write"] });
    await prisma.user.update({ where: { id: staff.id }, data: { permissions: ["sale:write"] } });
    await prisma.stallMember.upsert({
      where: { stallId_userId: { stallId: firstStall.id, userId: staff.id } },
      update: { role: Role.CASHIER },
      create: { stallId: firstStall.id, userId: staff.id, role: Role.CASHIER },
    });
  }

  console.log("Seed completado.");
  console.log("  Admin:      admin@puestito.mx / Puestito2024!");
  console.log("  Comerciante: comerciante1@demo.puestito / Demo2024!");
  console.log("  (comerciante2..5 igual patrón)");
  console.log("  Roles: yael@puestito.mx, admin.mercado@puestito.mx, vendedor@puestito.mx, empleado@puestito.mx (misma contraseña que Admin)");
}

main().finally(() => prisma.$disconnect());
