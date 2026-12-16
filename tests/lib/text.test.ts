import { describe, expect, it } from "vitest"

import {
  appendHashtags, decodeEntities, extractHashtags, FOLD_CHARS, foldPreview, hasErrors, htmlToText, linkedinPostUrl, lintPost,
  MAX_POST_CHARS, postLength, suggestHashtags, toLittleText,
} from "@/lib/text"

const codes = (t: string, o?: { hasImage?: boolean }) => lintPost(t, o).map((i) => i.code)

describe("toLittleText", () => {
  it("escapes every reserved character LinkedIn would otherwise use to truncate the post", () => {
    expect(toLittleText("a|b{c}d@e[f]g(h)i<j>k\\l*m_n~o")).toBe("a\\|b\\{c\\}d\\@e\\[f\\]g\\(h\\)i\\<j\\>k\\\\l\\*m\\_n\\~o")
  })
  it("keeps real hashtags and escapes a # that does not start one", () => {
    expect(toLittleText("#growth and #1 but not word#tag or # alone or ##double")).toBe("#growth and #1 but not word\\#tag or \\# alone or \\#\\#double")
  })
  it("keeps unicode hashtags", () => {
    expect(toLittleText("#café #日本")).toBe("#café #日本")
  })
  it("normalises CRLF line endings", () => {
    expect(toLittleText("a\r\nb\rc")).toBe("a\nb\nc")
  })
  it("leaves plain text alone", () => {
    expect(toLittleText("Plain text, with commas. And 50% off!")).toBe("Plain text, with commas. And 50% off!")
  })
  it("escapes the brackets of a would-be link", () => {
    expect(toLittleText("See [docs](https://x.test)")).toBe("See \\[docs\\]\\(https://x.test\\)")
  })
})

describe("postLength", () => {
  it("counts emoji and astral characters as one", () => {
    expect(postLength("👍🏽")).toBe(2)
    expect(postLength("𝔸bc")).toBe(3)
    expect(postLength("")).toBe(0)
  })
})

describe("foldPreview", () => {
  it("shows short posts whole", () => {
    expect(foldPreview("one\ntwo")).toEqual({ visible: "one\ntwo", folded: false })
  })
  it("folds after three lines", () => {
    const r = foldPreview("1\n2\n3\n4")
    expect(r).toEqual({ visible: "1\n2\n3", folded: true })
  })
  it("folds a long single paragraph on a word boundary", () => {
    const text = "word ".repeat(80).trim()
    const r = foldPreview(text)
    expect(r.folded).toBe(true)
    expect(postLength(r.visible)).toBeLessThanOrEqual(FOLD_CHARS)
    expect(r.visible.endsWith("word")).toBe(true)
  })
  it("ignores trailing blank lines when deciding the fold", () => {
    expect(foldPreview("a\nb\nc\n\n").folded).toBe(false)
  })
})

describe("extractHashtags", () => {
  it("finds tags once each, not inside words or URLs anchors", () => {
    expect(extractHashtags("#one two #two, (#three) email#no #one")).toEqual(["one", "two", "three"])
  })
  it("returns nothing for a lone #", () => {
    expect(extractHashtags("# heading")).toEqual([])
  })
})

describe("lintPost", () => {
  it("errors on an empty post without an image", () => {
    expect(codes("   ")).toEqual(["empty"])
    expect(codes("", { hasImage: true })).toEqual([])
  })
  it("errors on a post over the limit", () => {
    const issues = lintPost("x".repeat(MAX_POST_CHARS + 1))
    expect(issues.find((i) => i.code === "too_long")?.level).toBe("error")
    expect(hasErrors(issues)).toBe(true)
  })
  it("accepts a post exactly at the limit", () => {
    expect(hasErrors(lintPost("x".repeat(MAX_POST_CHARS)))).toBe(false)
  })
  it("warns about a long first line and many hashtags", () => {
    expect(codes(`${"a".repeat(151)}\nmore`)).toContain("long_hook")
    expect(codes("Post text here for testing #a #b #c #d #e #f")).toContain("many_hashtags")
    expect(codes("Post text here for testing #a #b #c #d #e")).not.toContain("many_hashtags")
  })
  it("gives tips for links, walls of text, mentions and very short posts", () => {
    expect(codes("Read this article at https://example.com today please")).toContain("has_link")
    expect(codes("w ".repeat(220))).toContain("wall_of_text")
    expect(codes("Thanks to @Sam for the idea, it was a great one")).toContain("mention")
    expect(codes("Short one")).toContain("very_short")
    expect(codes("Short one", { hasImage: true })).not.toContain("very_short")
  })
  it("tips are never errors", () => {
    expect(hasErrors(lintPost("Hi @x https://a.test"))).toBe(false)
  })
})

describe("suggestHashtags", () => {
  const text = "Hospitality teams win on handovers. A good handover saves the guest a repeat call. Handovers are culture."
  it("ranks frequent meaningful words and skips stopwords", () => {
    const tags = suggestHashtags(text)
    expect(tags[0]).toBe("handovers")
    expect(tags).not.toContain("good")
  })
  it("skips tags already present or excluded, and puts `always` first", () => {
    const tags = suggestHashtags(`${text} #handovers`, { exclude: ["culture"], always: ["#leadership"], limit: 3 })
    expect(tags[0]).toBe("leadership")
    expect(tags).not.toContain("handovers")
    expect(tags).not.toContain("culture")
    expect(tags.length).toBeLessThanOrEqual(3)
  })
  it("ignores URLs", () => {
    expect(suggestHashtags("https://example.com/reallylongpath only")).not.toContain("example")
  })
})

describe("appendHashtags", () => {
  it("adds missing tags on a new line", () => {
    expect(appendHashtags("Hello #one", ["#one", "two", " Three "])).toBe("Hello #one\n\n#two #Three")
  })
  it("returns the text unchanged when nothing is new", () => {
    expect(appendHashtags("Hello #One", ["one"])).toBe("Hello #One")
  })
})

describe("linkedinPostUrl", () => {
  it("builds feed links for share, ugcPost and activity URNs", () => {
    expect(linkedinPostUrl("urn:li:share:123")).toBe("https://www.linkedin.com/feed/update/urn:li:share:123/")
    expect(linkedinPostUrl("urn:li:ugcPost:9")).toBe("https://www.linkedin.com/feed/update/urn:li:ugcPost:9/")
    expect(linkedinPostUrl("urn:li:activity:7")).toBe("https://www.linkedin.com/feed/update/urn:li:activity:7/")
  })
  it("refuses anything else", () => {
    expect(linkedinPostUrl(null)).toBeNull()
    expect(linkedinPostUrl("urn:li:person:abc")).toBeNull()
    expect(linkedinPostUrl("urn:li:share:12/../x")).toBeNull()
  })
})

describe("htmlToText", () => {
  it("drops scripts and tags and decodes entities", () => {
    const t = htmlToText("<p>Hello&nbsp;<b>world</b> &amp; friends</p><script>alert(1)</script><p>Next &#8217;one&#x27;</p>")
    expect(t).toContain("Hello world & friends")
    expect(t).not.toContain("alert")
    expect(t).toContain("Next ’one'")
  })
  it("decodeEntities leaves unknown entities", () => {
    expect(decodeEntities("&bogus; &lt;")).toBe("&bogus; <")
  })
})
