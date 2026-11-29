// Cache borné en mémoire : conserve uniquement les derniers paquets visités.
export class PacketCache{
 constructor({maxEntries=3,maxBytes=24*1024*1024}={}){this.items=new Map();this.bytes=0;this.maxEntries=maxEntries;this.maxBytes=maxBytes;}
 clear(){this.items.clear();this.bytes=0;}
 get(key){if(!this.items.has(key))return null;const value=this.items.get(key);this.items.delete(key);this.items.set(key,value);return value;}
 set(key,value){if(this.items.has(key)){this.bytes-=this.items.get(key).byteLength;this.items.delete(key);}if(value.byteLength>this.maxBytes)return;this.items.set(key,value);this.bytes+=value.byteLength;while(this.items.size>this.maxEntries||this.bytes>this.maxBytes){const first=this.items.keys().next().value;this.bytes-=this.items.get(first).byteLength;this.items.delete(first);}}
}
