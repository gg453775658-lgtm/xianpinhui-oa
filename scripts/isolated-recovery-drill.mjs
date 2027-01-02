// The CLI only creates generated test fixtures using the existing fixture guards.
// It takes no source/target path, real database, credentials or output destination.
import {runIsolatedRecoveryDrill} from '../tests/core/recovery-drill/scenario.mjs';

const args=process.argv.slice(2);
if(args.length!==1||!['sqlite','postgres'].includes(args[0])){
 console.error('Usage: node scripts/isolated-recovery-drill.mjs sqlite|postgres');
 process.exitCode=2;
}else{
 try{console.log(JSON.stringify(await runIsolatedRecoveryDrill(args[0]),null,2));}
 catch(error){
  // No traceback, database connection details, auth tokens or row data in a report.
  const stage=typeof error?.message==='string'&&error.message.startsWith('Isolated recovery incomplete at ')?error.message:'Isolated recovery not completed';
  console.error(JSON.stringify({label:'[示例] C-B6a',status:'INCOMPLETE',dialect:args[0],message:stage}));
  process.exitCode=1;
 }
}
