import {createFileRoute} from "@tanstack/react-router"
async function run({request}){
 const {handle}=await import("../mysql/cloud.server")
 return handle(request)
}
export const Route=createFileRoute("/api/$")({server:{handlers:{GET:run,POST:run}}})
