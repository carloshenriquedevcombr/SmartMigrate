(() => {
 const cfg=globalThis.NEXUS_LICENSE_CONFIG||{},$=id=>document.getElementById(id);
 let active=false;
 function gate(){
   const box=$("licenseGate"),button=$("capture");
   if(cfg.testMode===true){
     active=true;
     if(box) box.hidden=true;
     if(button) button.disabled=false;
     const status=$("licenseStatus");
     if(status) status.textContent="Modo de teste local — licença dispensada.";
     document.dispatchEvent(new Event("nexus-license-ready"));
     return;
   }
   if(box) box.hidden=false;
   if(button) button.disabled=!active;
   if(box) box.classList.toggle("license-active",active);
 }
 function init(){
   if(cfg.testMode===true){gate();return;}
   const status=$("licenseStatus");
   if(status) status.textContent="Licenciamento ainda não configurado neste ambiente.";
   active=false;
   gate();
 }
 document.addEventListener("DOMContentLoaded",init);
 if(document.readyState!=="loading") init();
 globalThis.NexusLicense={isActive:()=>active};
})();
