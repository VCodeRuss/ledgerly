import {describe,expect,it} from "vitest";
import {sparklineGeometry} from "@/lib/shell/sparkline";
import {preferenceCookie,shortcutsCookie} from "@/lib/shell/preferences";
describe("T4.2 polish",()=>{
 it("maps normalized endpoints to padded plot coordinates",()=>{expect(sparklineGeometry([{coordinate:0},{coordinate:1000}])).toEqual({positions:[{x:5,y:90},{x:95,y:10}],path:"M5 90 L95 10"});});
 it("does not connect across missing snapshots",()=>{expect(sparklineGeometry([{coordinate:0},{coordinate:null},{coordinate:1000}]).path).toBe("M5 90 M95 10");});
 it("handles an empty chart",()=>{expect(sparklineGeometry([])).toEqual({positions:[],path:""});});
 it("centers a single point",()=>{expect(sparklineGeometry([{coordinate:500}]).positions).toEqual([{x:50,y:50}]);});
 it("persists the single-key shortcut opt-out without storing secrets",()=>{expect(preferenceCookie(shortcutsCookie,"off",true)).toBe("ledgerly_shortcuts=off; Path=/; Max-Age=31536000; SameSite=Lax; Secure");});
});
