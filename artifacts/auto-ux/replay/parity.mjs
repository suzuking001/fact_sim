import {FactSimRuntime} from "../../../mcp/dist/fact-sim-runtime.js";
import fs from "node:fs";
const runtime=new FactSimRuntime({repoRoot:process.cwd(),preferredPort:0});
try{
 const opts={suite:'quick',strictFinalParity:true,includeCurrentGraph:false,seeds:[1,12345],saveArtifacts:false};
 const report=await runtime.runEngineTests(opts);
 const {status,summary,failures,warnings}=report;
 fs.writeFileSync('artifacts/auto-ux/test-results/engine-quick.json',JSON.stringify({opts,status,summary,failures,warnings},null,2));
 console.log(JSON.stringify({status,summary}).slice(0,450));
 if(status!=='PASS'||summary.caseCount!==48)process.exitCode=1;
}finally{await runtime.close()}
