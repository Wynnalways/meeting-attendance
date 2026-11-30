import {rootHTML} from './service';
export const dynamic='force-dynamic';
export async function GET(){return new Response(rootHTML,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}})}
