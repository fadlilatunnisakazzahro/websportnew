import mysql from "mysql2/promise"
import jwt from "jsonwebtoken"
import {config} from "dotenv"
import {resolve} from "node:path"
const cloud=Boolean(process.env.VERCEL || process.env.SPORTWEB_BUILD)
const env=cloud?process.env:{...config({path:resolve(process.cwd(),"../backend/.env"),quiet:true,processEnv:{}}).parsed,...process.env}
const api=env.BACKEND_URL||"http://127.0.0.1:"+(env.PORT||5000)
export const pool=mysql.createPool(cloud?{
 host:env.TIDB_HOST,port:Number(env.TIDB_PORT)||4000,user:env.TIDB_USER,password:env.TIDB_PASSWORD,
 database:env.TIDB_DATABASE,ssl:{rejectUnauthorized:true},connectionLimit:3,dateStrings:true,enableKeepAlive:true
}:{host:env.DB_HOST||"127.0.0.1",port:Number(env.DB_PORT)||3306,user:env.DB_USER||"root",password:env.DB_PASSWORD||"",database:env.DB_NAME||"sportweb_demo",dateStrings:true})
export async function currentUser(authorization){
 if(!cloud){
  const response=await fetch(api+"/api/me",{headers:{authorization}})
  if(!response.ok)throw Error("Please sign in again")
  return (await response.json()).data
 }
 const payload=jwt.verify((authorization||"").replace(/^Bearer /,""),env.JWT_SECRET,{algorithms:["HS256"]})
 const [rows]=await pool.execute("SELECT id,full_name,binusian_id,email,role,created_at FROM users WHERE id=? AND session_version=?",[payload.id,payload.v])
 if(!rows.length)throw Error("Please sign in again")
 return rows[0]
}
const run=async(sql,args=[])=>(await pool.execute(sql,args))[0]
const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5))
const facility=f=>({...f,id:String(f.id),sport_type:f.category,notes:f.notes||"",location:f.location||"",description:f.description||"",image_url:f.image_url||"",open_time:f.open_time.slice(0,5),close_time:f.close_time.slice(0,5)})
const booking=b=>({...b,id:String(b.id),user_id:String(b.user_id),facility_id:String(b.facility_id),date:b.booking_date,start_min:minutes(b.start_time),end_min:minutes(b.end_time),start_time:b.start_time.slice(0,5),end_time:b.end_time.slice(0,5),duration_min:b.duration*60})
const select="SELECT b.*, f.name AS facility_name, f.category AS sport_type FROM bookings b JOIN facilities f ON b.facility_id=f.id WHERE "
export async function session(authorization){
 if(!authorization)throw Error("Please sign in")
 const u=await currentUser(authorization)
 const user={...u,id:String(u.id),role:u.role}
 const Facility={
 list:async()=> (await run("SELECT * FROM facilities WHERE is_active=1")).map(f=>{const item=facility(f);if(user.role!=="admin")delete item.notes;return item}),
 get:async id=>(await Facility.list()).find(f=>f.id===id)}
 const history=async()=> (await run(select+"b.user_id=? ORDER BY b.booking_date DESC",[user.id])).map(booking)
 const Booking={
 get:async id=>user.role==="admin"?(await run(select+"b.id=?",[id])).map(booking)[0]:(await history()).find(b=>b.id===id),
 async filter(q){
 const conditions=[],args=[]
 for(const k of ["facility_id","user_id","booking_code"])if(q[k]!=null){conditions.push("b."+k+"=?");args.push(q[k])}
 if(q.date){conditions.push(q.date.$gte?"b.booking_date>=?":"b.booking_date=?");args.push(q.date.$gte||q.date)}
 if(q.status)conditions.push("b.status IN ('confirmed','pending')")
 return {items:(await run(select+conditions.join(" AND "),args)).map(booking)}
 },
 async create(b){
 const r=await run("INSERT INTO bookings(booking_code,user_id,facility_id,booking_date,start_time,end_time,duration,status,purpose) VALUES(?,?,?,?,?,?,?,'confirmed',?)",[b.booking_code,user.id,b.facility_id,b.date,b.start_time,b.end_time,b.duration_min/60,b.purpose])
 return {...b,id:String(r.insertId)}
 },
 async update(id,b){
 if(b.status==="cancelled"){
 const r=await run("UPDATE bookings SET status='cancelled',cancelled_at=NOW(),cancelled_by=?,notes=? WHERE id=? AND status<>'cancelled' AND (user_id=? OR ?='admin')",[b.cancelled_by,b.notes,id,user.id,user.role])
 if(!r.affectedRows)throw Error("This booking cannot be cancelled.")
 }
 else await run("UPDATE bookings SET booking_date=?,start_time=?,end_time=? WHERE id=? AND user_id=? AND status='confirmed'",[b.date,b.start_time,b.end_time,id,user.id])
 }}
 async function profile(p){
 if(p)await run("UPDATE users SET binusian_id=?,member_type=?,study_program=?,phone=? WHERE id=?",[p.binusian_id||null,p.member_type,p.study_program,p.phone,user.id])
 return (await run("SELECT member_type,study_program,phone FROM users WHERE id=?",[user.id]))[0]
 }

 async function admin({action,id,form:f,start,end}){
  if(user.role!=="admin")throw Error("Administrators only.")
  if(action==="report"){
   const rows=await run("SELECT b.*, f.name AS facility_name,f.category AS sport_type,u.full_name AS user_name,u.email AS user_email,u.binusian_id,u.member_type FROM bookings b JOIN facilities f ON f.id=b.facility_id JOIN users u ON u.id=b.user_id WHERE b.booking_date BETWEEN ? AND ? ORDER BY b.booking_date,b.start_time",[start,end])
   return rows.map(booking)
  }
  if(action==="delete"){
   const result=await run("UPDATE facilities SET is_active=0 WHERE id=? AND is_active=1 AND NOT EXISTS(SELECT 1 FROM bookings WHERE facility_id=? AND status IN ('confirmed','pending') AND TIMESTAMP(booking_date,end_time)>UTC_TIMESTAMP()+INTERVAL 7 HOUR)",[id,id])
   if(!result.affectedRows)throw Error("Check for upcoming bookings before removing this facility.")
   return true
  }
  const values=[f.name,f.sport_type,f.location,f.capacity,f.open_time,f.close_time,f.slot_minutes,f.status,f.image_url,f.description,f.notes]
  const fields="name=?,category=?,location=?,capacity=?,open_time=?,close_time=?,slot_minutes=?,status=?,image_url=?,description=?,notes=?"
  if(action==="create")return String((await run("INSERT INTO facilities SET "+fields,values)).insertId)
  if(action==="update"){
   await run("UPDATE facilities SET "+fields+" WHERE id=? AND is_active=1",[...values,id])
   return id
  }
  throw Error("Unknown action")
 }
 return {user,entities:{Facility,Booking,history,profile,admin}}
}
