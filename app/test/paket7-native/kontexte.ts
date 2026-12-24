import React,{createContext,useContext} from 'react';
export const Konto=createContext<any>(null);
export const useDaten=()=>useContext(Konto).daten;
export const useSupabase=()=>({supabase:useContext(Konto).client});
const nichts=()=>{};
export const useProfil=()=>({markierte:[],geleerteChats:[],istBlockiert:()=>false,markieren:nichts,chatLeeren:nichts,blockieren:nichts});
export const useEinstellungen=()=>({an:(k:string)=>k==='entersenden',einstellungen:{},setzen:async()=>true});
