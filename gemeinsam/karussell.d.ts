export interface Medium {url:string;typ:'image'|'video';mime?:string;sekunden?:number;}
export function liste(e:{medien?:Medium[];mediaUrl?:string|null;mediaUri?:string;media_url?:string}):Medium[];
export function verschieben<T extends Medium>(m:T[],von:number,nach:number):T[];
export function entfernen<T extends Medium>(m:T[],bei:number):T[];
export function pruefen(m:unknown):string|null;
