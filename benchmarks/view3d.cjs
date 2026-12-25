// Where plan positions show in the 3D view, worked out from how the camera frames a home. The page itself tells nothing of its camera.
const {Box3,PerspectiveCamera,Vector3,Spherical}=require('three');
const {BuildingModel}=require('../studio/scene/building.ts'),{frameEveryTurn}=require('../studio/scene/framing.ts');
const VIEW=new Vector3(0.26,1.5,0.8).normalize(),UP=Math.tan(35*Math.PI/360);
const known=new Map();
function boundsOf(plan){
  if(!known.has(plan)){const model=new BuildingModel();model.update(plan);known.set(plan,new Box3().copy(model.building.bounds));model.dispose();}
  return known.get(plan);
}

/**
 * The view of a plan right after Fit on a canvas with this box on the page. `turned` and `tilted` are the pixels of a drag
 * across and down since then. The result maps plan millimetres and a height above the floor to a position on the page.
 */
exports.viewOf=(plan,{x,y,width,height},turned=0,tilted=0)=>{
  const bounds=boundsOf(plan),centre=bounds.getCenter(new Vector3()),size=bounds.getSize(new Vector3());
  const {distance,shift}=frameEveryTurn({radius:Math.hypot(size.x,size.z)/2,rise:size.y/2},Math.acos(VIEW.y),{across:UP*width/height,up:UP});
  const camera=new PerspectiveCamera(35,width/height,0.05,500),way=new Spherical().setFromVector3(VIEW);
  way.theta-=2*Math.PI*turned/height;way.phi-=2*Math.PI*tilted/height;way.radius=distance*1.01;
  camera.position.copy(centre).add(new Vector3().setFromSpherical(way));camera.lookAt(centre);
  camera.setViewOffset(width,height,0,shift/UP*height/2,width,height);camera.updateMatrixWorld();
  return (px,py,high=0)=>{const at=new Vector3(px/1000,(plan.level.elevation+high)/1000,py/1000).project(camera);return [x+(at.x+1)/2*width,y+(1-at.y)/2*height];};
};
