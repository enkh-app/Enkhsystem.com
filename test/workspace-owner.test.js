const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
function load(name){const m={exports:{}};const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src',name+'.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function('exports','require','module',code)(m.exports,()=>({getAuthState:async()=>({authenticated:false})}),m);return m.exports;}
const {requireWorkspaceOwner}=load('workspace-owner');const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
test('stable UUID accepted without session-derived fallback',async()=>assert.equal(await requireWorkspaceOwner(a,async()=>({authenticated:true,user:{workspaceOwnerId:a}})),a));
test('old backend, anonymous, malformed owner and account switch fail closed',async()=>{for(const auth of [{authenticated:true,user:{accountId:'legacy'}},{authenticated:false},{authenticated:true,user:{workspaceOwnerId:'malformed'}},{authenticated:true,user:{workspaceOwnerId:b}}])await assert.rejects(requireWorkspaceOwner(a,async()=>auth),{message:'WORKSPACE_IDENTITY_UNAVAILABLE'});});
test('recovery copy MN EN ZH has exact key parity and no unresolved placeholders',()=>{const {workspaceRecoveryCopy:c,workspaceRecoveryText:t}=load('workspace-recovery-copy');for(const lang of ['mn','en','zh']){assert.deepEqual(Object.keys(c[lang]),Object.keys(c.mn));for(const key of Object.keys(c.mn)){assert.ok(c[lang][key]);assert.doesNotMatch(t(lang,key,{total:1,chat:1,search:0,action:0,revision:2,time:'fixture'}),/\{\w+\}/);}}});

test('existing recovery notice follows a language switch',()=>{const {workspaceRecoveryText:t,translateWorkspaceRecoveryNotice:translate}=load('workspace-recovery-copy');assert.equal(translate(t('en','restored',{revision:2}),'zh',{revision:2}),t('zh','restored',{revision:2}));});

function apiHarness(responseStatus=200) {
 const requests=[];const m={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/api.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const fetch=async(url,options)=>{requests.push({url,options});return {ok:responseStatus<400,status:responseStatus,json:async()=>responseStatus===409?{error:{code:'WORKSPACE_IDENTITY_CONFLICT'}}:{revision:3,workspace:{version:1,sessions:[],entries:[]}}};};
 new Function('exports','require','module','process','__DEV__','fetch',code)(m.exports,()=>{throw Error('UNEXPECTED_IMPORT');},m,{env:{}},false,fetch);
 return {api:m.exports,requests};
}
test('Workspace writes carry the original expected owner and preserve identity-conflict status',async()=>{const h=apiHarness(409);await assert.rejects(h.api.importCloudWorkspace({version:1,sessions:[],entries:[]},a),e=>e.status===409&&e.code==='WORKSPACE_IDENTITY_CONFLICT');assert.equal(h.requests.length,1);assert.equal(h.requests[0].options.headers['X-Enkh-Workspace-Owner'],a);});
test('Workspace write without stable owner fails locally before HTTP',async()=>{const h=apiHarness();await assert.rejects(h.api.syncCloudWorkspace({},2),e=>e.status===409);assert.equal(h.requests.length,0);});

test('shared sidebar and Workspace sync labels recognize stable synced state',()=>{const source=fs.readFileSync(path.join(__dirname,'../src/i18n.tsx'),'utf8');const ast=ts.createSourceFile('i18n.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);const fn=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='syncLabelKey');const code=ts.transpileModule(fn.getText(ast),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;const m={exports:{}};new Function('exports','module',code)(m.exports,m);assert.equal(m.exports.syncLabelKey('synced'),'sync.saved');assert.equal(m.exports.syncLabelKey('saved'),'sync.saved');assert.equal(m.exports.syncLabelKey('pending'),'sync.pending');});
