import {URL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync,readFileSync} from 'node:fs';
import {id} from './ordinary-draft-fixtures.mjs';
export function privateLeafDb(){
 const db=new DatabaseSync(':memory:');
 db.exec('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON;');
 const root=new URL('../../packages/db/prisma/sqlite/migrations/',import.meta.url);
 const history=readdirSync(root).filter(d=>/^20261230[0-9]{6}_/.test(d)).sort();
 if(history.length!==29||history[28]!=='20261230002900_delivery_picking_internal_trips'||history[27]!=='20261230002800_intake_source_and_confirmed_drafts'||history[26]!=='20261230002700_core_inventory_count'||history[24]!=='20261230002500_smart_text_intake'||history[25]!=='20261230002600_core_quarantine_recheck'||history.some((n,i)=>!n.startsWith('20261230'+String((i+1)*100).padStart(6,'0')+'_')))throw Error('Expected continuous actual 001–029 migration names');
 for(const d of history){
  db.exec(readFileSync(new URL(d+'/migration.sql',root),'utf8'));
 }
 db.exec('BEGIN');
 const add=(table,...values)=>db.prepare('INSERT INTO '+table+' VALUES('+values.map(()=>'?').join(',')+')').run(...values);
 add('organization',id(1),'example-org');add('project',id(2),id(1),'example-p');add('project_profile',id(1),id(2),'[示例] 项目','BUSINESS','ACTIVE','2026-01-01',null,1);
 add('customer',id(3),id(1),'example-c','[示例] 客户','ACTIVE',1);add('project_customer',id(1),id(2),id(3),'ACTIVE','2026-01-01',null,1);
 add('warehouse',id(4),id(1),'example-w');add('warehouse_profile',id(1),id(4),'[示例] 仓','ACTIVE','2026-01-01',null,1);add('project_warehouse',id(1),id(2),id(4),'ACTIVE','2026-01-01',null,1);
 add('sku',id(6),id(1),'ex-sku','[示例] 土豆','','ACTIVE',1,id(7),1);add('sku_unit',id(7),id(1),id(6),'kg','千克','ACTIVE',1,1);add('sku_unit_version',id(1),id(6),id(7),1,'2026-01-01',1,1);add('project_sku',id(1),id(2),id(6),'ACTIVE','2026-01-01',null,1);
 add('app_user',id(9),id(1),null,'example-maker',1,1);add('app_user',id(10),id(1),null,'example-reviewer',1,1);
 db.exec('COMMIT');return {db,add};
}
