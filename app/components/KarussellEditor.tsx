import React,{useRef,useState} from 'react';
import { View, Pressable, FlatList, Image, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './AppText';
import { Modal } from './SperrModal';
import * as ImagePicker from 'expo-image-picker';
import * as K from '../../gemeinsam/karussell';
import * as Reel from '../../gemeinsam/reel';
import * as Story from '../../gemeinsam/story';
import { MedienEditor, medienEditorZurueck } from './MedienEditor';
import { fotoAufbereiten } from '../lib/aufnahmeBild';
import { aktuelleVorgabe } from '../lib/medienwahl';
import { istWebm, WEBM_GRUND } from '../lib/videoFormat';
import { wegwerfen } from '../lib/videoSchnitt';
import { neueId, zeitText, type EntwurfMedium } from '../lib/medienBearbeitung';
export function KarussellEditor({start,onFertig,onClose}:{start:EntwurfMedium[];onFertig:(m:EntwurfMedium[])=>void;onClose:()=>void}){
 const [medien,setMedien]=useState(start),[fehler,setFehler]=useState(''),[busy,setBusy]=useState(false),[offen,setOffen]=useState<string|null>(null);
 const rand=useSafeAreaInsets();
 const imEditor=medien.find(m=>m.id===offen);
 const hinzufuegen=async()=>{setBusy(true);setFehler('');try{
  const r=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images','videos'],allowsMultipleSelection:true,selectionLimit:0,orderedSelection:true,quality:1});
  if(r.canceled)return;
  const neu:EntwurfMedium[]=[],gruende:string[]=[];
  for(const a of r.assets){
   if(a.type==='video'){
    // Das Gerät nennt Millisekunden, der Browser Sekunden (wie CameraScreen).
    const sekunden=(a.duration||0)/(Platform.OS==='web'?1:1000);
    const grund=istWebm(a.mimeType,a.uri)?WEBM_GRUND:Reel.pruefen(sekunden);
    if(grund)gruende.push(grund);
    else neu.push({id:neueId(),url:a.uri,typ:'video',mime:a.mimeType,sekunden,bytes:a.fileSize??null,breite:a.width||undefined,hoehe:a.height||undefined});
   }else{
    // Als neues JPEG: Aufnahmeort und Drehvermerk bleiben zurück.
    try{const f=await fotoAufbereiten(a.uri,{kante:aktuelleVorgabe().bildKante});neu.push({id:neueId(),url:f.uri,typ:'image',mime:'image/jpeg',breite:f.breite,hoehe:f.hoehe});}
    catch{gruende.push('Ein Bild ließ sich nicht öffnen.');}
   }}
  // Eine unbrauchbare Datei nimmt die übrige Auswahl nicht mit.
  setMedien(m=>[...m,...neu]);
  if(gruende.length)setFehler([...new Set(gruende)].join(' '));
 }catch(e:any){setFehler(e.message||'Die Auswahl ließ sich nicht öffnen.');}finally{setBusy(false);}};
 const weiter=()=>{const i=medien.findIndex(m=>m.typ==='video'&&Story.videoPruefen({bytes:m.bytes??undefined}));
  if(i>=0)return setFehler(`Medium ${i+1}: ${Story.videoPruefen({bytes:medien[i].bytes??undefined})} Kürze es unter „Bearbeiten“.`);
  onFertig(medien);};
 // Ergebnisse des Editors, die hier entstanden sind. Was von außen kam, gehört dem Entwurf und bleibt.
 const eigene=useRef(new Set<string>());
 const freigeben=(behalten:EntwurfMedium[])=>{const da=new Set(behalten.flatMap(m=>[m.url,m.original?.url]));
  for(const u of [...eigene.current])if(!da.has(u)){eigene.current.delete(u);wegwerfen(u);}};
 const uebernehmen=(e:EntwurfMedium)=>{const neu=medien.map(x=>x.id===e.id?e:x);if(e.original&&e.url!==e.original.url)eigene.current.add(e.url);
  setMedien(neu);setFehler('');setOffen(null);freigeben(neu);};
 const entfernen=(i:number)=>{const neu=K.entfernen(medien,i);setMedien(neu);freigeben(neu);};
 const abbrechen=()=>{freigeben([]);onClose();};
 return <Modal visible animationType="slide" onRequestClose={()=>{if(!medienEditorZurueck.current?.()&&!busy)abbrechen();}}>
  <View style={{flex:1,padding:24,paddingTop:60,backgroundColor:'#fff',gap:16}} aria-hidden={!!imEditor} importantForAccessibility={imEditor?'no-hide-descendants':'auto'} accessibilityElementsHidden={!!imEditor}>
   <Text accessibilityRole="header" style={{fontSize:24,color:'#111'}}>Medien auswählen</Text>
   <Text style={{color:'#111'}}>{medien.length} Aufnahmen · Reihenfolge von oben nach unten</Text>
   <FlatList data={medien} keyExtractor={m=>m.id} renderItem={({item,index})=><View style={{flexDirection:'row',gap:8,alignItems:'center',paddingVertical:10}}>
    {item.typ==='image'?<Image source={{uri:item.url}} style={{width:54,height:54}}/>:<Text style={{color:'#111'}}>Video</Text>}
    <View style={{flex:1}}><Text style={{color:'#111'}}>{index+1}. {item.typ==='video'?'Video':'Bild'}{item.typ==='video'&&item.sekunden?` · ${zeitText(item.sekunden)}`:''}</Text>
     {!!item.original&&<Text testID={`medium-bearbeitet-${index+1}`} style={{color:'#555',fontSize:12}}>bearbeitet</Text>}
     <Pressable disabled={busy} accessibilityRole="button" testID={`medium-bearbeiten-${index+1}`} accessibilityLabel={`Medium ${index+1} bearbeiten`} onPress={()=>setOffen(item.id)}><Text style={{color:'#1261d7',paddingVertical:6}}>{item.typ==='video'?'Ansehen und bearbeiten':'Bearbeiten'}</Text></Pressable></View>
    <Pressable disabled={index===0||busy} accessibilityLabel={`Medium ${index+1} nach vorn`} onPress={()=>setMedien(m=>K.verschieben(m,index,index-1))}><Text style={{color:'#1261d7',padding:8}}>↑</Text></Pressable>
    <Pressable disabled={index===medien.length-1||busy} accessibilityLabel={`Medium ${index+1} nach hinten`} onPress={()=>setMedien(m=>K.verschieben(m,index,index+1))}><Text style={{color:'#1261d7',padding:8}}>↓</Text></Pressable>
    <Pressable disabled={busy} accessibilityLabel={`Medium ${index+1} entfernen`} onPress={()=>entfernen(index)}><Text style={{color:'#1261d7',padding:8}}>×</Text></Pressable>
   </View>}/>
   {!!fehler&&<Text accessibilityRole="alert" style={{color:'#a11'}}>{fehler}</Text>}
   <Pressable accessibilityRole="button" disabled={busy} onPress={hinzufuegen}><Text style={{color:'#1261d7',padding:12}}>Bilder und Videos hinzufügen</Text></Pressable>
   <Pressable accessibilityRole="button" disabled={busy||!medien.length} onPress={weiter}><Text style={{color:'#1261d7',padding:12}}>Weiter zur Beschreibung</Text></Pressable>
   <Pressable accessibilityRole="button" disabled={busy} onPress={abbrechen}><Text style={{color:'#1261d7',padding:12}}>Abbrechen</Text></Pressable>
  </View>
  {imEditor&&<MedienEditor key={imEditor.id} medium={imEditor} oben={rand.top} unten={rand.bottom} onAbbrechen={()=>setOffen(null)} onFertig={uebernehmen}/>}
 </Modal>;
}
