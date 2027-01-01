// Shared by the panel and worker. Store readable key names and translate
// to a Windows virtual key only at the native boundary.
export const defaults = {roll:{mods:3,key:'['},pause:{mods:3,key:'S'}}
export const modifiers = ['L Ctrl','L Shift','L Alt','R Ctrl','R Shift','R Alt']
export const rows = [
  Array.from({length:12},(_,i)=>'F'+(i+1)),
  [...'1234567890-='],
  [...'QWERTYUIOP[]'],
  [..."ASDFGHJKL;'"],
  [...'ZXCVBNM,./']
]
const codes = new Map(Object.entries({';':186,'=':187,',':188,'-':189,'.':190,'/':191,'[':219,']':221,"'":222}))
rows[0].forEach((label,i)=>codes.set(label,112+i))
for(const label of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ')codes.set(label,label.charCodeAt(0))

export function problem(pair) {
  for(const item of [pair?.roll,pair?.pause]){
    if(!item || !codes.has(item.key) || !Number.isInteger(item.mods) || item.mods<0 || item.mods>63)
      return 'Choose a supported key.'
    const sides = item.mods | (item.mods >> 3)
    if(!sides)return 'Select at least one modifier.'
    if(item.mods & (item.mods >> 3) & 7)return 'Choose one side for each modifier.'
    if(item.key==='F10' || ((sides&7)===3 && item.key==='V'))return 'That shortcut is reserved by REDnode.'
    if((sides&4) && item.key==='F4')return 'Alt + F4 closes the game. Choose another key.'
  }
  if(pair.roll.mods===pair.pause.mods && pair.roll.key===pair.pause.key)
    return 'Choose a different shortcut for each action.'
  return ''
}
export function packed({mods,key}){ return (mods<<8) | codes.get(key) }
export function label({mods,key}){
  return [...modifiers.filter((_,i)=>mods & (1<<i)),key].join(' + ')
}
