import {checkinHTML} from '../../service';
export const dynamic='force-dynamic';
export async function GET(){return new Response(checkinHTML,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})}
