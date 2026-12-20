const DATA_URL = "data/stations.json";
const ROUTE_URL = "https://valhalla1.openstreetmap.de/route";
const INITIAL_CENTER = [37.263,127.071];
let map, stations=[], current=null, currentMarker=null, markers=new Map(), routeLine=null;

const el=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const valid=s=>Number.isFinite(s.lat)&&Number.isFinite(s.lon);
function kmDistance(a,b){
 const R=6371000,rad=x=>x*Math.PI/180;
 const dLat=rad(b.lat-a.lat),dLon=rad(b.lon-a.lon),la=rad(a.lat),lb=rad(b.lat);
 const h=Math.sin(dLat/2)**2+Math.cos(la)*Math.cos(lb)*Math.sin(dLon/2)**2;
 return 2*R*Math.asin(Math.sqrt(h));
}
function distanceText(m){return m<1000?`${Math.round(m)}m (직선거리)`:`${(m/1000).toFixed(1)}km (직선거리)`;}
function hoursText(obj){
 if(!obj||!obj.start||!obj.end)return "정보 없음";
 if(obj.start==="00:00"&&obj.end==="23:59")return "00:00~23:59";
 if(obj.start==="00:00"&&obj.end==="00:00")return "운영하지 않음/정보 확인 필요";
 return `${obj.start}~${obj.end}`;
}
function initMap(){
 map=L.map("map").setView(INITIAL_CENTER,13);
 L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
}
function focusStation(s){
  if(!valid(s)) return;
  const mapElement = el("map");
  const mapTop = mapElement.getBoundingClientRect().top
                 + window.scrollY;
  window.scrollTo({
    top: mapTop - 15,
    behavior: "smooth"
  });
  setTimeout(()=>{
    map.invalidateSize();
    map.setView([s.lat, s.lon], 17);
    markers.get(s.id)?.openPopup();
  }, 400);
}
function addMarkers(){
 for(const s of stations){
  if(!valid(s))continue;
  const marker=L.marker([s.lat,s.lon]).addTo(map);
  marker.bindPopup(`<b>${esc(s.name)}</b><br>${esc(s.installation)}<br>${esc(s.address)}`);
  markers.set(s.id,marker);
 }
}
function render(){
 const mode=el("sort").value;
 let list=[...stations];
 if(mode==="name")list.sort((a,b)=>a.name.localeCompare(b.name,"ko"));
 else if(current)list.sort((a,b)=>(valid(a)?kmDistance(current,a):Infinity)-(valid(b)?kmDistance(current,b):Infinity));
 el("count").textContent=`(${stations.length}개 설치 기록)`;
 const date=stations.map(s=>s.dataDate).filter(Boolean).sort().at(-1);
 el("updated").textContent=date?`제공 데이터 기준일: ${date}`:"";
 el("stations").innerHTML=list.map(s=>{
  const dist=current&&valid(s)?distanceText(kmDistance(current,s)):(valid(s)?"현재 위치 확인 후 거리 표시":"좌표 없음");
  const photo=s.photo?`<img class="photo" src="${esc(s.photo)}" alt="${esc(s.name)} 충전소 사진">`:`<div class="photo no-photo">사진<br>미등록</div>`;
  return `<article class="card">${photo}<div>
   <h3>${esc(s.name)}</h3>
   <p class="meta">${esc(s.installation)}</p>
   <p class="meta">${esc(s.address)}</p>
   <p class="meta">평일 ${hoursText(s.weekday)} · 토요일 ${hoursText(s.saturday)} · 공휴일 ${hoursText(s.holiday)}</p>
   <p class="meta">동시 충전 ${s.simultaneousUse??"정보 없음"}대 · 문의 ${esc(s.phone||"정보 없음")}</p>
   <div class="distance">${dist}</div>
   <div class="actions"><button data-action="map" data-id="${s.id}" ${valid(s)?"":"disabled"}>지도에서 보기</button><button class="route" data-action="route" data-id="${s.id}" ${current&&valid(s)?"":"disabled"}>경로 안내</button></div>
  </div></article>`;
 }).join("");
}
function locate(){
 if(!navigator.geolocation){el("gps-status").textContent="이 브라우저는 위치 기능을 지원하지 않습니다.";return;}
 el("gps-status").textContent="현재 위치 확인 중...";
 navigator.geolocation.getCurrentPosition(pos=>{
  current={lat:pos.coords.latitude,lon:pos.coords.longitude};
  if(currentMarker)map.removeLayer(currentMarker);
  currentMarker=L.marker([current.lat,current.lon],{icon:L.divIcon({className:"",html:'<div class="user-marker"></div>',iconSize:[18,18],iconAnchor:[9,9]})}).addTo(map).bindPopup("현재 위치");
  map.setView([current.lat,current.lon],15);
  el("gps-status").textContent=`위치 확인 완료 · 위치 정확도 약 ${Math.round(pos.coords.accuracy)}m`;
  render();
 },err=>{
  el("gps-status").textContent=err.code===1?"위치 권한이 거부되었습니다. 브라우저 설정에서 허용해 주세요.":err.code===3?"위치 확인 시간이 초과되었습니다. 다시 시도해 주세요.":"현재 위치를 확인하지 못했습니다. GPS 설정을 확인해 주세요.";
 },{enableHighAccuracy:true,timeout:15000,maximumAge:30000});
}
function decodePolyline(str,precision=6){
 let i=0,lat=0,lon=0,out=[],factor=10**precision;
 while(i<str.length){
  let result=0,shift=0,b;
  do{b=str.charCodeAt(i++)-63;result|=(b&31)<<shift;shift+=5;}while(b>=32);
  lat+=(result&1)?~(result>>1):(result>>1);
  result=0;shift=0;
  do{b=str.charCodeAt(i++)-63;result|=(b&31)<<shift;shift+=5;}while(b>=32);
  lon+=(result&1)?~(result>>1):(result>>1);
  out.push([lat/factor,lon/factor]);
 }
 return out;
}
async function showRoute(s){
 if(!current){alert("먼저 현재 위치를 확인해 주세요.");return;}
 el("route-box").hidden=false;el("route-title").textContent=`${s.name}까지 경로`;
 el("route-info").textContent="자동 경로 계산 중입니다...";el("instructions").innerHTML="";
 if(routeLine)map.removeLayer(routeLine);
 const request={
  locations:[{lat:current.lat,lon:current.lon},{lat:s.lat,lon:s.lon}],
  costing:"pedestrian",
  costing_options:{pedestrian:{type:"wheelchair",walking_speed:3,max_grade:8,step_penalty:600}},
  units:"kilometers",shape_format:"polyline6",
  directions_options:{units:"kilometers",language:"ko-KR"}
 };
 try{
  const res=await fetch(`${ROUTE_URL}?json=${encodeURIComponent(JSON.stringify(request))}`);
  if(!res.ok)throw new Error(`경로 서버 응답 ${res.status}`);
  const json=await res.json();
  const trip=json.trip,leg=trip?.legs?.[0];
  if(!leg?.shape)throw new Error("경로를 찾지 못했습니다.");
  const coords=decodePolyline(leg.shape);
  routeLine=L.polyline(coords,{color:"#1769d2",weight:7,opacity:.88}).addTo(map);
  map.fitBounds(routeLine.getBounds(),{padding:[25,25]});
  const dist=trip.summary?.length;
  const mins=Math.round((trip.summary?.time||0)/60);
  el("route-info").textContent=`경로 거리 약 ${Number(dist).toFixed(2)}km · 예상 ${mins}분 (참고값)`;
  el("instructions").innerHTML=(leg.maneuvers||[]).map(m=>`<li>${esc(m.instruction||"경로를 따라 이동하세요.")}</li>`).join("")||"<li>지도에 표시된 선을 참고하세요.</li>";
 }catch(e){
  el("route-info").textContent="자동 경로를 불러오지 못했습니다. 목적지 위치를 지도에서 확인하거나 잠시 후 다시 시도해 주세요.";
  el("instructions").innerHTML=`<li>${esc(e.message)}</li>`;
  map.setView([s.lat,s.lon],16);markers.get(s.id)?.openPopup();
 }
}
async function start(){
 initMap();
 el("gps-btn").addEventListener("click",locate);
 el("sort").addEventListener("change",render);
 el("route-close").addEventListener("click",()=>{el("route-box").hidden=true;if(routeLine){map.removeLayer(routeLine);routeLine=null;}});
 el("stations").addEventListener("click",e=>{
  const b=e.target.closest("button[data-action]");if(!b)return;
  const s=stations.find(x=>x.id===b.dataset.id);if(!s)return;
 if(b.dataset.action==="map"&&valid(s)){
   focusStation(s);
 }
 
 if(b.dataset.action==="route"&&valid(s)){
   focusStation(s);
   showRoute(s);
 }
 });
 try{
  const res=await fetch(DATA_URL);if(!res.ok)throw new Error("충전소 데이터 파일을 불러오지 못했습니다.");
  stations=await res.json();addMarkers();render();
 }catch(e){el("count").textContent=e.message;}
}
start();
