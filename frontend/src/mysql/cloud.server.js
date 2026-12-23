import bcrypt from "bcryptjs"
import jwt from "jsonwebtoken"
import {pool,currentUser} from "./db.server"
export async function handle(request){
 const env=process.env
 const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}})
 const error=(message,status)=>reply({success:false,message},status)
 if(!env.TIDB_HOST||!env.TIDB_DATABASE||!env.TIDB_USER||!env.TIDB_PASSWORD||!env.JWT_SECRET||env.JWT_SECRET.length<32)return error("Online database setup incomplete.",503)
 const path=new URL(request.url).pathname
 if(path==="/api/me"&&request.method==="GET"){
  try{return reply({success:true,data:await currentUser(request.headers.get("authorization"))})}
  catch{return error("Please sign in again.",401)}
 }
 if(path!=="/api/auth/login"||request.method!=="POST")return error("Please use a demo account.",403)
 if(!request.headers.get("content-type")?.includes("application/json"))return error("JSON required",415)
 try{
  const {email,password}=await request.json()
  const [rows]=await pool.execute("SELECT id,email,password_hash,session_version FROM users WHERE email=? LIMIT 1",[String(email||"").trim().toLowerCase()])
  const u=rows[0]
  if(!u||typeof password!=="string"||!await bcrypt.compare(password,u.password_hash))return error("Incorrect email or password.",401)
  const token=jwt.sign({id:u.id,v:u.session_version},env.JWT_SECRET,{expiresIn:"8h"})
  return reply({success:true,data:{token}})
 }catch{return error("Please try again later.",503)}
}
