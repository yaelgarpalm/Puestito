import { DefaultSession } from 'next-auth';

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      firstname?: string;
      lastname?: string;
      token?: string;
      accessToken?: string;
      apiToken?: string;
      role?: string;
    } & DefaultSession['user'];
    puestito?: {
      userId: string;
      roles: string[];
      /** Rol principal (el de mayor jerarquía): SUPER_ADMIN, MARKET_ADMIN, MERCHANT, CASHIER… */
      role: string | null;
      stallIds: string[];
      marketIds: string[];
      /** Puesto y mercado principales (el primero de cada lista). */
      stallId: string | null;
      marketId: string | null;
      /** Teléfono en modo ayudante (permisos reducidos, aplicados en servidor). */
      helperMode: boolean;
    };
  }

  interface User {
    id: string;
    accessToken?: string;
    apiToken?: string;
    role?: string;
    tokenType?: string;
    expiresIn?: number;
    puestitoRoles?: string;
    puestitoRole?: string;
    puestitoStallIds?: string[];
    puestitoMarketIds?: string[];
    puestitoHelperMode?: boolean;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    accessToken?: string;
    apiToken?: string;
    role?: string;
    id?: string;
    provider?: string;
    puestitoUserId?: string;
    puestitoRoles?: string;
    puestitoRole?: string;
    puestitoStallIds?: string[];
    puestitoMarketIds?: string[];
  }
}
