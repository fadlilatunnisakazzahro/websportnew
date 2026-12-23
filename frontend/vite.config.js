import { nitro } from "nitro/vite"
import { defineConfig } from "vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import react from "@vitejs/plugin-react"
import {readFileSync,existsSync} from "node:fs"
import {parseEnv} from "node:util"
import {resolve} from "node:path"
const path=resolve("../backend/.env")
const env=existsSync(path)?parseEnv(readFileSync(path,"utf8")):{}
export default defineConfig({
 server:{port:5174,strictPort:true,host:"localhost",proxy:{"/api":process.env.BACKEND_URL||env.BACKEND_URL||"http://127.0.0.1:"+(env.PORT||5000)}},
 resolve:{alias:{ "cloudflare:workers":resolve("src/mysql/document.js"),
 "@/api/base44Client":resolve("src/mysql/client.js"),
 "@/lib/auth-middleware":resolve("src/mysql/auth.js"),
 "base44:document":resolve("src/mysql/document.js"),
 "@":resolve("src")
 }},
 define:{"import.meta.env.VITE_CLOUD":JSON.stringify(Boolean(process.env.VERCEL || process.env.SPORTWEB_BUILD)),"import.meta.env.VITE_LOCAL_MYSQL":"true"},
 plugins:[tanstackStart({srcDirectory:"src"}),...(process.env.VERCEL || process.env.SPORTWEB_BUILD ? [nitro({preset:"vercel"})] : []),react()]
})
