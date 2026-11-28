import { describe, expect, it } from "vitest";
import { categoryBody, tagBody, cleanName, parseAppearance, appearanceKey, colorFromHex } from "@/lib/firefly/classification-model";
import { mapCategory, mapTag } from "@/lib/firefly/mappers";

describe("T2.1 classification", () => {
  it("creates category payloads using server color and trimmed names", () => {
    expect(categoryBody("  Food ", "  meals  ", "amber")).toEqual({name:"Food",notes:"meals",color:"B7791F"});
  });
  it("preserves external colors when not changed", () => {
    expect(categoryBody("Food", "", "neutral", "00AABB").color).toBe("00AABB");
    expect(categoryBody("Food", "", "green", "00AABB").color).toBe("16805D");
    expect(colorFromHex("#6366f1")).toBe("indigo");
  });
  it("uses tag rather than name and excludes UI preferences", () => {
    expect(tagBody("  vacation ", "")).toEqual({tag:"vacation",description:null});
  });
  it("rejects blank names and overly long names", () => {
    expect(()=>cleanName("  ")).toThrow();
    expect(()=>cleanName("x".repeat(256))).toThrow();
  });
  it("validates local appearance without trusting arbitrary values", () => {
    expect(parseAppearance('{"icon":"coffee","color":"amber"}')).toEqual({icon:"coffee",color:"amber"});
    expect(parseAppearance('{"icon":"unknown","color":"__proto__"}')).toEqual({icon:"default",color:"neutral"});
    expect(parseAppearance("not-json")).toEqual({icon:"default",color:"neutral"});
  });
  it("isolates preference keys by resource type and mode", () => {
    expect(new Set([appearanceKey("category","1",false),appearanceKey("tag","1",false),appearanceKey("category","1",true)]).size).toBe(3);
  });
  it("maps official response names and preserves category color", () => {
    expect(mapCategory({type:"categories",id:"1",attributes:{name:"Food",color:"B7791F"}})).toMatchObject({id:"1",name:"Food",color:"B7791F"});
    expect(mapTag({type:"tags",id:"1",attributes:{tag:"vacation"}})).toMatchObject({id:"1",name:"vacation"});
  });
});
