import {resolve} from 'node:path';
import {openStorage} from '../server/storage.mjs';
import {initializeAdmin,normalizeEmail} from '../server/auth.mjs';
const storage=openStorage(resolve(process.env.DATA_DIR||'data'),resolve('drizzle'));
try{await initializeAdmin(storage.db,normalizeEmail(process.env.ADMIN_EMAIL),process.env.ADMIN_PASSWORD,process.env.ADMIN_NAME,true);console.log('Admin password updated. Previous sessions revoked.');}
finally{storage.db.close();}
