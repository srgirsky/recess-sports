// A release marker alone previously accepted a sleeve twisting about its own
// axis. Check the actual elbow/hand arc, and the live possession-to-release seam.
import { describe, expect, it } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { applyFrame, type SceneRefs } from './bridge';
import type { LiveFrame } from '../sim/game';
import { AnimationDirector } from './AnimationDirector';
import { ProxyCharacter } from './ProxyCharacter';
import { buildProceduralClips } from './proceduralClips';
import { clipSpec, FPS } from './clips';
import { throwPreparationCue } from './actionCues';
import { ROSTER, getCharacter } from '../../data/characters';
import { autoAssign } from '../../systems/lineup';
import { beginPlay, plannedThrow, stepPlay } from '../sim/play';
import { G } from '../sim/units';
import { DEFENSE } from '../sim/params';
import { basePos, VENUE_GEOMETRY } from '../sim/field';
import { makeRng } from '../sim/rng';

describe('overhand throwing',()=>{
  it('raises the elbow, cocks the hand, extends forward and follows through',()=>{
    const kid=new ProxyCharacter(ROSTER[0].visual);
    const dir=new AnimationDirector(kid.mesh,{clips:buildProceduralClips()});
    const bone=(name:string)=>kid.bones.find(b=>b.name===name)!;
    const at=(name:string)=>bone('Spine2').worldToLocal(bone(name).getWorldPosition(new Vector3()));
    for(const clip of ['throw_overhand','throw_quick'] as const){
      const release=clipSpec(clip).marker!.frame;
      dir.seek(clip,release*.55/FPS);kid.root.updateMatrixWorld(true);
      const shoulder=at('RightArm'),elbow=at('RightForeArm'),cocked=at('RightHand');
      expect(elbow.y-shoulder.y).toBeGreaterThan(.12);
      expect(cocked.y-shoulder.y).toBeGreaterThan(.5);
      expect(cocked.z-shoulder.z).toBeLessThan(0);
      dir.seek(clip,release/FPS);kid.root.updateMatrixWorld(true);
      const hand=at('RightHand'),upper=at('RightForeArm').sub(at('RightArm')).normalize();
      const fore=hand.clone().sub(at('RightForeArm')).normalize();
      expect(upper.dot(fore)).toBeGreaterThan(.95);
      expect(hand.z-at('RightArm').z).toBeGreaterThan(.7);
      expect(hand.y-at('RightArm').y).toBeGreaterThan(.3);
      dir.seek(clip,(release+(clipSpec(clip).frames-release)*.55)/FPS);kid.root.updateMatrixWorld(true);
      expect(at('RightHand').y).toBeLessThan(hand.y-.4);
    }
    dir.dispose();kid.dispose();
  });

  it('holds preparation without releasing and resumes at the real release marker',()=>{
    const kid=new ProxyCharacter(ROSTER[0].visual),dir=new AnimationDirector(kid.mesh,{clips:buildProceduralClips()});
    dir.prepareThrow(.2);dir.update(2);
    expect(dir.action!.time).toBeCloseTo(.2);
    expect(dir.action!.paused).toBe(true);
    dir.playToMarker('throw_overhand',0);
    expect(dir.action!.time).toBeCloseTo(11/FPS);
    expect(dir.action!.paused).toBe(false);
    dir.update(.1);expect(dir.action!.time).toBeGreaterThan(11/FPS);
    dir.prepareThrow(.2);dir.cancelThrowPreparation();
    expect(dir.playing).toBe('field_ready');
    dir.dispose();kid.dispose();
  });

  it.each([false,true])('keeps the ball on the throwing hand through release (mirrored field %s)',mirrored=>{
    const s=beginPlay({launch:{exitVelocityFts:45,launchAngleDeg:-2,sprayDeg:0,spinRpm:-400,heightFt:2.5},
      batter:ROSTER[0],runners:[],defence:autoAssign(ROSTER.slice(0,9).map(c=>c.id)).positions,
      lookup:getCharacter,outs:0,geo:VENUE_GEOMETRY.park},makeRng('throw-choreography'));
    const refs: SceneRefs={kids:new Map(),directors:new Map(),ball:new Object3D()};
    for(const f of s.fielders){
      const kid=new ProxyCharacter(getCharacter(f.charId)!.visual);
      refs.kids.set(f.charId,kid);refs.directors.set(f.charId,new AnimationDirector(kid.mesh,{clips:buildProceduralClips()}));
    }
    // The game mirrors the entire field, including the ball and every kid.
    if(mirrored){
      const field=new Object3D();
      field.scale.x=-1;
      field.add(refs.ball,...Array.from(refs.kids.values(),kid=>kid.root));
    }
    const ballWorld=()=>refs.ball.getWorldPosition(new Vector3());
    let prepared=false,released=false,lastTime=0;
    for(let n=0;n<3600 && s.phase==='live';n++){
      stepPlay(s,1/60);
      const before=JSON.stringify(s);
      plannedThrow(s);
      const cue=throwPreparationCue(s);
      if(cue)refs.directors.get(cue.characterId)!.prepareThrow(cue.timeSec);
      const release=s.events.find(e=>e.t==='throw'||e.t==='relay');
      if(release && 'fielder' in release)refs.directors.get(release.fielder)!.playToMarker('throw_overhand',0);
      // A slow paint may arrive after the one-tick release event was consumed.
      applyFrame(refs,{phase:'live',play:release ? {...s,events:[]} : s} as LiveFrame,1/60);
      expect(JSON.stringify(s)).toBe(before);
      if(cue?.at){
        prepared=true;lastTime=cue.timeSec;expect(lastTime).toBeLessThan(11/FPS);
        const kid=refs.kids.get(cue.characterId)!;
        const palm=kid.bones.find(b=>b.name==='RightHand')!.localToWorld(new Vector3(.12,-.04,0));
        expect(ballWorld().distanceTo(palm)).toBeLessThan(1e-6);
      }
      if(release && 'fielder' in release){
        released=true;expect(prepared).toBe(true);expect(lastTime).toBeGreaterThan(8/FPS);
        const palm=refs.kids.get(release.fielder)!.bones.find(b=>b.name==='RightHand')!.localToWorld(new Vector3(.12,-.04,0));
        expect(ballWorld().distanceTo(palm)).toBeLessThan(1e-6);
        // A resync replaces the throw object. Keep the offset from the
        // release hand and fade it smoothly to zero over a quarter flight.
        const flight=s.throw!;
        const from=new Vector3(flight.from.x,DEFENSE.CATCH_CENTRE_FT,flight.from.z);
        const offset=refs.ball.position.clone().sub(from);
        const to=flight.target.kind==='base'?basePos(flight.target.base):flight.target.at;
        const end=new Vector3(to.x,DEFENSE.CATCH_CENTRE_FT,to.z);
        const duration=flight.arrivesAtSec-flight.releasedAtSec;
        // The reducer stores release and arrival, keeping the loose ball
        // parked. Never move it by hand to make the renderer look correct.
        for(const progress of [.125,.25,.5,.75,1]){
          const play:typeof s={...s,events:[],throw:{...flight},
            elapsedSec:flight.releasedAtSec+duration*progress};
          applyFrame(refs,{phase:'live',play} as LiveFrame,1/60);
          const expected=from.clone().lerp(end,progress);
          expected.y+=G*duration*duration*progress*(1-progress)/2;
          expected.addScaledVector(offset,progress === .125 ? .5 : 0);
          expect(refs.ball.position.distanceTo(expected)).toBeLessThan(1e-6);
          expect(JSON.stringify(s)).toBe(before);
        }
        break;
      }
    }
    expect(released).toBe(true);
    for(const d of refs.directors.values())d.dispose();
    for(const kid of refs.kids.values())kid.dispose();
  });
});
