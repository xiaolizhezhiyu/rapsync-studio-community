// The audio clock owns transport. A short, bounded linear compositor
// animation bridges missing JS frames without scheduling any audio ahead.
let cursorGuide=null;
function clearCursorGuide(){
  if(!cursorGuide)return;
  cursorGuide.animation.cancel();cursorGuide=null;
}
function guideCursor(el,x,position,scale,edge){
  const move=px=>'translate3d('+px.toFixed(4)+'px,0,0)';
  el.style.transform=move(x);
  const now=document.timeline?.currentTime;
  if(!state.playing||document.hidden||el.hidden||reducedTimelineMotion.matches||
     ac.state!=='running'||ac.currentTime<anchor||!el.animate||now==null||
     room.editDrag||room.selectingRange||!(scale>0))return clearCursorGuide();
  let end=Math.min(state.duration,edge);
  if(state.recording?.started)end=Math.min(end,state.recording.end);
  if(room.active&&room.rangePlaying&&room.range)end=Math.min(end,room.range[1]);
  if(state.reviewEnd)end=Math.min(end,state.reviewEnd);
  if(state.loop&&state.active>=0)end=Math.min(end,state.shown[state.active+1]?.time??state.duration);
  const speed=scale*state.rate/1000,remaining=(end-position)*1000/state.rate;
  if(!(remaining>0&&speed>0))return clearCursorGuide();
  const g=cursorGuide;
  if(g&&g.el===el&&g.speed===speed&&g.end===end&&now<g.until-70&&
     Math.abs(x-(g.x+(now-g.at)*speed))<=speed*18)return;
  clearCursorGuide();
  if(remaining<70)return;
  const duration=Math.min(750,remaining);
  const animation=el.animate([{transform:move(x)},{transform:move(x+duration*speed)}],
    {duration,easing:'linear',fill:'forwards'});
  animation.startTime=now;
  cursorGuide={el,animation,speed,x,at:now,until:now+duration,end};
}
reducedTimelineMotion.addEventListener?.('change',clearCursorGuide);
