// Imprime secretos nuevos para .env.
import { randomBytes } from "node:crypto";
import * as webpush from "web-push";
const v = webpush.generateVAPIDKeys();
const secret = () => randomBytes(32).toString("base64url");
console.log(`APP_SECRET=${secret()}\nTASKS_SECRET=${secret()}\nVAPID_PUBLIC_KEY=${v.publicKey}\nVAPID_PRIVATE_KEY=${v.privateKey}`);
