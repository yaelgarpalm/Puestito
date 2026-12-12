import { test } from "node:test";
import assert from "node:assert/strict";
import { staffRedirect } from "../src/lib/staff-guard.ts";

const tok = (roles: string, stalls: string[]) => ({ puestitoUserId: "u", puestitoRoles: roles, puestitoStallIds: stalls });

test("sin sesión, los paneles mandan al login y lo público pasa", () => {
  assert.match(staffRedirect("/puesto", null) ?? "", /^\/puesto\/login/);
  assert.match(staffRedirect("/admin", null) ?? "", /^\/puesto\/login/);
  assert.equal(staffRedirect("/mercados", null), null);
  assert.equal(staffRedirect("/puesto/registro", null), null);
});

test("modo ayudante: solo cobrar y pedidos, todo lo demás regresa a cobrar", () => {
  const helper = { ...tok("MERCHANT", ["s1"]), puestitoHelperMode: true };
  assert.equal(staffRedirect("/puesto/cobrar-rapido", helper), null);
  assert.equal(staffRedirect("/puesto/cobrar", helper), null);
  assert.equal(staffRedirect("/puesto/ayudante", helper), null);
  for (const p of ["/puesto", "/puesto/caja", "/puesto/ventas", "/puesto/productos", "/puesto/ajustes", "/admin"]) {
    assert.equal(staffRedirect(p, helper), "/puesto/cobrar-rapido", p);
  }
});

test("cada rol llega a su panel", () => {
  assert.equal(staffRedirect("/puesto", tok("MERCHANT", ["s1"])), null);
  assert.equal(staffRedirect("/admin", tok("MERCHANT", ["s1"])), "/puesto");
  assert.equal(staffRedirect("/admin", tok("CASHIER", ["s1"])), "/puesto");
  assert.equal(staffRedirect("/puesto", tok("MARKET_ADMIN", [])), "/admin");
  assert.equal(staffRedirect("/puesto", tok("CUSTOMER", [])), "/mercados");
  assert.equal(staffRedirect("/puesto", tok("SUPER_ADMIN", [])), null);
});
