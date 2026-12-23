import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const VERSION = "v1";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * Criptografia envelope: cada valor tem chave própria, embrulhada pela chave da organização, que é derivada da
 * chave mestra. `purpose` e a organização entram como dado autenticado: um valor copiado para outra organização
 * ou para outro uso não abre.
 */
export interface OrgSecrets {
  seal(organizationId: string, purpose: string, value: string): string;
  open(organizationId: string, purpose: string, sealed: string): string;
}

function encrypt(key: Buffer, plain: Buffer, aad: Buffer): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(aad);
  return Buffer.concat([iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
}

function decrypt(key: Buffer, sealed: Buffer, aad: Buffer): Buffer {
  const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES });
  decipher.setAAD(aad).setAuthTag(sealed.subarray(-TAG_BYTES));
  return Buffer.concat([decipher.update(sealed.subarray(IV_BYTES, -TAG_BYTES)), decipher.final()]);
}

export function createOrgSecrets(masterKey: string): OrgSecrets {
  const organizationKey = (organizationId: string): Buffer =>
    Buffer.from(hkdfSync("sha256", masterKey, organizationId, "app.org-key", KEY_BYTES));
  const aadOf = (organizationId: string, purpose: string): Buffer => Buffer.from(`${organizationId}:${purpose}`);

  return {
    seal(organizationId, purpose, value) {
      const aad = aadOf(organizationId, purpose);
      const dataKey = randomBytes(KEY_BYTES);
      const wrapped = encrypt(organizationKey(organizationId), dataKey, aad);
      const body = encrypt(dataKey, Buffer.from(value), aad);
      return [VERSION, wrapped.toString("base64url"), body.toString("base64url")].join(".");
    },
    open(organizationId, purpose, sealed) {
      const [version, wrapped, body] = sealed.split(".");
      if (version !== VERSION || !wrapped || !body) throw new Error("Expected a v1 sealed value");
      const aad = aadOf(organizationId, purpose);
      const dataKey = decrypt(organizationKey(organizationId), Buffer.from(wrapped, "base64url"), aad);
      return decrypt(dataKey, Buffer.from(body, "base64url"), aad).toString();
    },
  };
}
