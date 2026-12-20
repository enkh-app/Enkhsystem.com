'use strict';
// Copy the approved static release only. Never execute the preserved AI frontend.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),source=path.join(root,'website-v4-3-live-stage'),output=path.join(root,'dist');
function fail(code){throw new Error(code)}
const manifest=JSON.parse(fs.readFileSync(path.join(root,'website-v4-3-live-stage.release.json'),'utf8'));
if(manifest.releaseSha256!=='61155393dfdfcdd83d2029b1296b753a0f9c28cea30e14d22bcf2c7475d8a751')fail('RELEASE_IDENTITY_MISMATCH');
if(!Array.isArray(manifest.files)||manifest.files.length!==77)fail('RELEASE_FILE_COUNT_MISMATCH');
const files=[];
function list(dir,base=''){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const name=base+e.name;if(e.isSymbolicLink())fail('SYMLINK_NOT_ALLOWED');if(e.isDirectory())list(path.join(dir,e.name),name+'/');else if(e.isFile())files.push(name);else fail('UNSUPPORTED_ENTRY')}}
list(source);if(files.length!==manifest.files.length)fail('UNEXPECTED_RELEASE_FILE');
const names=new Set();for(const f of manifest.files){if(typeof f.path!=='string'||f.path.startsWith('/')||f.path.includes('\\')||f.path.split('/').some(s=>!s||s==='.'||s==='..')||names.has(f.path))fail('UNSAFE_MANIFEST_PATH');names.add(f.path);if(!files.includes(f.path))fail('RELEASE_FILE_MISSING');const b=fs.readFileSync(path.join(source,f.path));if(b.length!==f.bytes||crypto.createHash('sha256').update(b).digest('hex')!==f.sha256)fail('RELEASE_CONTENT_MISMATCH')}
if(fs.existsSync(output))fail('OUTPUT_ALREADY_EXISTS');
const branch=process.env.CF_PAGES_BRANCH;if(!branch)fail('PAGES_BRANCH_REQUIRED');
if(branch!=='website-v4-3-stage')fail('STAGING_BRANCH_REQUIRED');const production=false;fs.mkdirSync(output);
for(const f of manifest.files){const target=path.join(output,f.path);fs.mkdirSync(path.dirname(target),{recursive:true});let b=fs.readFileSync(path.join(source,f.path));if(!production){if(f.path.endsWith('.html'))b=Buffer.from(b.toString('utf8').replace('<meta name="robots" content="index, follow">','<meta name="robots" content="noindex, nofollow">'));else if(f.path==='robots.txt')b=Buffer.from('User-agent: *\nDisallow: /\n');else if(f.path==='_headers')b=Buffer.from(b.toString('utf8')+'  X-Robots-Tag: noindex, nofollow\n')}fs.writeFileSync(target,b)}
console.log(JSON.stringify({verdict:'PASS',mode:production?'production':'preview',files:manifest.files.length,aiBuildExecuted:false,externalRequests:0}));


