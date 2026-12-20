var lr = Object.create;
var Dn = Object.defineProperty;
var fr = Object.getOwnPropertyDescriptor;
var mr = Object.getOwnPropertyNames;
var hr = Object.getPrototypeOf,
  gr = Object.prototype.hasOwnProperty;
var be = (t, e) => () => {
  try {
    return (e || t((e = { exports: {} }).exports, e), e.exports);
  } catch (n) {
    throw ((e = 0), n);
  }
};
var Er = (t, e, n, i) => {
  if ((e && typeof e == "object") || typeof e == "function")
    for (let r of mr(e))
      !gr.call(t, r) &&
        r !== n &&
        Dn(t, r, {
          get: () => e[r],
          enumerable: !(i = fr(e, r)) || i.enumerable,
        });
  return t;
};
var yr = (t, e, n) => (
  (n = t != null ? lr(hr(t)) : {}),
  Er(
    e || !t || !t.__esModule
      ? Dn(n, "default", { value: t, enumerable: !0 })
      : n,
    t,
  )
);
var Bn = be((as, At) => {
  var R = String,
    On = function () {
      return {
        isColorSupported: !1,
        reset: R,
        bold: R,
        dim: R,
        italic: R,
        underline: R,
        inverse: R,
        hidden: R,
        strikethrough: R,
        black: R,
        red: R,
        green: R,
        yellow: R,
        blue: R,
        magenta: R,
        cyan: R,
        white: R,
        gray: R,
        bgBlack: R,
        bgRed: R,
        bgGreen: R,
        bgYellow: R,
        bgBlue: R,
        bgMagenta: R,
        bgCyan: R,
        bgWhite: R,
        blackBright: R,
        redBright: R,
        greenBright: R,
        yellowBright: R,
        blueBright: R,
        magentaBright: R,
        cyanBright: R,
        whiteBright: R,
        bgBlackBright: R,
        bgRedBright: R,
        bgGreenBright: R,
        bgYellowBright: R,
        bgBlueBright: R,
        bgMagentaBright: R,
        bgCyanBright: R,
        bgWhiteBright: R,
      };
    };
  At.exports = On();
  At.exports.createColors = On;
});
var Fn = be((ze) => {
  Object.defineProperty(ze, "__esModule", { value: !0 });
  ze.default =
    /((['"])(?:(?!\2|\\).|\\(?:\r\n|[\s\S]))*(\2)?|`(?:[^`\\$]|\\[\s\S]|\$(?!\{)|\$\{(?:[^{}]|\{[^}]*\}?)*\}?)*(`)?)|(\/\/.*)|(\/\*(?:[^*]|\*(?!\/))*(\*\/)?)|(\/(?!\*)(?:\[(?:(?![\]\\]).|\\.)*\]|(?![\/\]\\]).|\\.)+\/(?:(?!\s*(?:\b|[\u0080-\uFFFF$\\'"~({]|[+\-!](?!=)|\.?\d))|[gmiyus]{1,6}\b(?![\u0080-\uFFFF$\\]|\s*(?:[+\-*%&|^<>!=?({]|\/(?![\/*])))))|(0[xX][\da-fA-F]+|0[oO][0-7]+|0[bB][01]+|(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?)|((?!\d)(?:(?!\s)[$\w\u0080-\uFFFF]|\\u[\da-fA-F]{4}|\\u\{[\da-fA-F]+\})+)|(--|\+\+|&&|\|\||=>|\.{3}|(?:[+\-\/%&|^]|\*{1,2}|<{1,2}|>{1,3}|!=?|={1,2})=?|[?~.,:;[\](){}])|(\s+)|(^$|[\s\S])/g;
  ze.matchToToken = function (t) {
    var e = { type: "invalid", value: t[0], closed: void 0 };
    return (
      t[1]
        ? ((e.type = "string"), (e.closed = !!(t[3] || t[4])))
        : t[5]
          ? (e.type = "comment")
          : t[6]
            ? ((e.type = "comment"), (e.closed = !!t[7]))
            : t[8]
              ? (e.type = "regex")
              : t[9]
                ? (e.type = "number")
                : t[10]
                  ? (e.type = "name")
                  : t[11]
                    ? (e.type = "punctuator")
                    : t[12] && (e.type = "whitespace"),
      e
    );
  };
});
var jn = be((Be) => {
  "use strict";
  Object.defineProperty(Be, "__esModule", { value: !0 });
  Be.isIdentifierChar = Un;
  Be.isIdentifierName = $r;
  Be.isIdentifierStart = _n;
  var vt =
      "\xAA\xB5\xBA\xC0-\xD6\xD8-\xF6\xF8-\u02C1\u02C6-\u02D1\u02E0-\u02E4\u02EC\u02EE\u0370-\u0374\u0376\u0377\u037A-\u037D\u037F\u0386\u0388-\u038A\u038C\u038E-\u03A1\u03A3-\u03F5\u03F7-\u0481\u048A-\u052F\u0531-\u0556\u0559\u0560-\u0588\u05D0-\u05EA\u05EF-\u05F2\u0620-\u064A\u066E\u066F\u0671-\u06D3\u06D5\u06E5\u06E6\u06EE\u06EF\u06FA-\u06FC\u06FF\u0710\u0712-\u072F\u074D-\u07A5\u07B1\u07CA-\u07EA\u07F4\u07F5\u07FA\u0800-\u0815\u081A\u0824\u0828\u0840-\u0858\u0860-\u086A\u0870-\u0887\u0889-\u088F\u08A0-\u08C9\u0904-\u0939\u093D\u0950\u0958-\u0961\u0971-\u0980\u0985-\u098C\u098F\u0990\u0993-\u09A8\u09AA-\u09B0\u09B2\u09B6-\u09B9\u09BD\u09CE\u09DC\u09DD\u09DF-\u09E1\u09F0\u09F1\u09FC\u0A05-\u0A0A\u0A0F\u0A10\u0A13-\u0A28\u0A2A-\u0A30\u0A32\u0A33\u0A35\u0A36\u0A38\u0A39\u0A59-\u0A5C\u0A5E\u0A72-\u0A74\u0A85-\u0A8D\u0A8F-\u0A91\u0A93-\u0AA8\u0AAA-\u0AB0\u0AB2\u0AB3\u0AB5-\u0AB9\u0ABD\u0AD0\u0AE0\u0AE1\u0AF9\u0B05-\u0B0C\u0B0F\u0B10\u0B13-\u0B28\u0B2A-\u0B30\u0B32\u0B33\u0B35-\u0B39\u0B3D\u0B5C\u0B5D\u0B5F-\u0B61\u0B71\u0B83\u0B85-\u0B8A\u0B8E-\u0B90\u0B92-\u0B95\u0B99\u0B9A\u0B9C\u0B9E\u0B9F\u0BA3\u0BA4\u0BA8-\u0BAA\u0BAE-\u0BB9\u0BD0\u0C05-\u0C0C\u0C0E-\u0C10\u0C12-\u0C28\u0C2A-\u0C39\u0C3D\u0C58-\u0C5A\u0C5C\u0C5D\u0C60\u0C61\u0C80\u0C85-\u0C8C\u0C8E-\u0C90\u0C92-\u0CA8\u0CAA-\u0CB3\u0CB5-\u0CB9\u0CBD\u0CDC-\u0CDE\u0CE0\u0CE1\u0CF1\u0CF2\u0D04-\u0D0C\u0D0E-\u0D10\u0D12-\u0D3A\u0D3D\u0D4E\u0D54-\u0D56\u0D5F-\u0D61\u0D7A-\u0D7F\u0D85-\u0D96\u0D9A-\u0DB1\u0DB3-\u0DBB\u0DBD\u0DC0-\u0DC6\u0E01-\u0E30\u0E32\u0E33\u0E40-\u0E46\u0E81\u0E82\u0E84\u0E86-\u0E8A\u0E8C-\u0EA3\u0EA5\u0EA7-\u0EB0\u0EB2\u0EB3\u0EBD\u0EC0-\u0EC4\u0EC6\u0EDC-\u0EDF\u0F00\u0F40-\u0F47\u0F49-\u0F6C\u0F88-\u0F8C\u1000-\u102A\u103F\u1050-\u1055\u105A-\u105D\u1061\u1065\u1066\u106E-\u1070\u1075-\u1081\u108E\u10A0-\u10C5\u10C7\u10CD\u10D0-\u10FA\u10FC-\u1248\u124A-\u124D\u1250-\u1256\u1258\u125A-\u125D\u1260-\u1288\u128A-\u128D\u1290-\u12B0\u12B2-\u12B5\u12B8-\u12BE\u12C0\u12C2-\u12C5\u12C8-\u12D6\u12D8-\u1310\u1312-\u1315\u1318-\u135A\u1380-\u138F\u13A0-\u13F5\u13F8-\u13FD\u1401-\u166C\u166F-\u167F\u1681-\u169A\u16A0-\u16EA\u16EE-\u16F8\u1700-\u1711\u171F-\u1731\u1740-\u1751\u1760-\u176C\u176E-\u1770\u1780-\u17B3\u17D7\u17DC\u1820-\u1878\u1880-\u18A8\u18AA\u18B0-\u18F5\u1900-\u191E\u1950-\u196D\u1970-\u1974\u1980-\u19AB\u19B0-\u19C9\u1A00-\u1A16\u1A20-\u1A54\u1AA7\u1B05-\u1B33\u1B45-\u1B4C\u1B83-\u1BA0\u1BAE\u1BAF\u1BBA-\u1BE5\u1C00-\u1C23\u1C4D-\u1C4F\u1C5A-\u1C7D\u1C80-\u1C8A\u1C90-\u1CBA\u1CBD-\u1CBF\u1CE9-\u1CEC\u1CEE-\u1CF3\u1CF5\u1CF6\u1CFA\u1D00-\u1DBF\u1E00-\u1F15\u1F18-\u1F1D\u1F20-\u1F45\u1F48-\u1F4D\u1F50-\u1F57\u1F59\u1F5B\u1F5D\u1F5F-\u1F7D\u1F80-\u1FB4\u1FB6-\u1FBC\u1FBE\u1FC2-\u1FC4\u1FC6-\u1FCC\u1FD0-\u1FD3\u1FD6-\u1FDB\u1FE0-\u1FEC\u1FF2-\u1FF4\u1FF6-\u1FFC\u2071\u207F\u2090-\u209C\u2102\u2107\u210A-\u2113\u2115\u2118-\u211D\u2124\u2126\u2128\u212A-\u2139\u213C-\u213F\u2145-\u2149\u214E\u2160-\u2188\u2C00-\u2CE4\u2CEB-\u2CEE\u2CF2\u2CF3\u2D00-\u2D25\u2D27\u2D2D\u2D30-\u2D67\u2D6F\u2D80-\u2D96\u2DA0-\u2DA6\u2DA8-\u2DAE\u2DB0-\u2DB6\u2DB8-\u2DBE\u2DC0-\u2DC6\u2DC8-\u2DCE\u2DD0-\u2DD6\u2DD8-\u2DDE\u3005-\u3007\u3021-\u3029\u3031-\u3035\u3038-\u303C\u3041-\u3096\u309B-\u309F\u30A1-\u30FA\u30FC-\u30FF\u3105-\u312F\u3131-\u318E\u31A0-\u31BF\u31F0-\u31FF\u3400-\u4DBF\u4E00-\uA48C\uA4D0-\uA4FD\uA500-\uA60C\uA610-\uA61F\uA62A\uA62B\uA640-\uA66E\uA67F-\uA69D\uA6A0-\uA6EF\uA717-\uA71F\uA722-\uA788\uA78B-\uA7DC\uA7F1-\uA801\uA803-\uA805\uA807-\uA80A\uA80C-\uA822\uA840-\uA873\uA882-\uA8B3\uA8F2-\uA8F7\uA8FB\uA8FD\uA8FE\uA90A-\uA925\uA930-\uA946\uA960-\uA97C\uA984-\uA9B2\uA9CF\uA9E0-\uA9E4\uA9E6-\uA9EF\uA9FA-\uA9FE\uAA00-\uAA28\uAA40-\uAA42\uAA44-\uAA4B\uAA60-\uAA76\uAA7A\uAA7E-\uAAAF\uAAB1\uAAB5\uAAB6\uAAB9-\uAABD\uAAC0\uAAC2\uAADB-\uAADD\uAAE0-\uAAEA\uAAF2-\uAAF4\uAB01-\uAB06\uAB09-\uAB0E\uAB11-\uAB16\uAB20-\uAB26\uAB28-\uAB2E\uAB30-\uAB5A\uAB5C-\uAB69\uAB70-\uABE2\uAC00-\uD7A3\uD7B0-\uD7C6\uD7CB-\uD7FB\uF900-\uFA6D\uFA70-\uFAD9\uFB00-\uFB06\uFB13-\uFB17\uFB1D\uFB1F-\uFB28\uFB2A-\uFB36\uFB38-\uFB3C\uFB3E\uFB40\uFB41\uFB43\uFB44\uFB46-\uFBB1\uFBD3-\uFD3D\uFD50-\uFD8F\uFD92-\uFDC7\uFDF0-\uFDFB\uFE70-\uFE74\uFE76-\uFEFC\uFF21-\uFF3A\uFF41-\uFF5A\uFF66-\uFFBE\uFFC2-\uFFC7\uFFCA-\uFFCF\uFFD2-\uFFD7\uFFDA-\uFFDC",
    Ln =
      "\xB7\u0300-\u036F\u0387\u0483-\u0487\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7\u0610-\u061A\u064B-\u0669\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u06F0-\u06F9\u0711\u0730-\u074A\u07A6-\u07B0\u07C0-\u07C9\u07EB-\u07F3\u07FD\u0816-\u0819\u081B-\u0823\u0825-\u0827\u0829-\u082D\u0859-\u085B\u0897-\u089F\u08CA-\u08E1\u08E3-\u0903\u093A-\u093C\u093E-\u094F\u0951-\u0957\u0962\u0963\u0966-\u096F\u0981-\u0983\u09BC\u09BE-\u09C4\u09C7\u09C8\u09CB-\u09CD\u09D7\u09E2\u09E3\u09E6-\u09EF\u09FE\u0A01-\u0A03\u0A3C\u0A3E-\u0A42\u0A47\u0A48\u0A4B-\u0A4D\u0A51\u0A66-\u0A71\u0A75\u0A81-\u0A83\u0ABC\u0ABE-\u0AC5\u0AC7-\u0AC9\u0ACB-\u0ACD\u0AE2\u0AE3\u0AE6-\u0AEF\u0AFA-\u0AFF\u0B01-\u0B03\u0B3C\u0B3E-\u0B44\u0B47\u0B48\u0B4B-\u0B4D\u0B55-\u0B57\u0B62\u0B63\u0B66-\u0B6F\u0B82\u0BBE-\u0BC2\u0BC6-\u0BC8\u0BCA-\u0BCD\u0BD7\u0BE6-\u0BEF\u0C00-\u0C04\u0C3C\u0C3E-\u0C44\u0C46-\u0C48\u0C4A-\u0C4D\u0C55\u0C56\u0C62\u0C63\u0C66-\u0C6F\u0C81-\u0C83\u0CBC\u0CBE-\u0CC4\u0CC6-\u0CC8\u0CCA-\u0CCD\u0CD5\u0CD6\u0CE2\u0CE3\u0CE6-\u0CEF\u0CF3\u0D00-\u0D03\u0D3B\u0D3C\u0D3E-\u0D44\u0D46-\u0D48\u0D4A-\u0D4D\u0D57\u0D62\u0D63\u0D66-\u0D6F\u0D81-\u0D83\u0DCA\u0DCF-\u0DD4\u0DD6\u0DD8-\u0DDF\u0DE6-\u0DEF\u0DF2\u0DF3\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u0E50-\u0E59\u0EB1\u0EB4-\u0EBC\u0EC8-\u0ECE\u0ED0-\u0ED9\u0F18\u0F19\u0F20-\u0F29\u0F35\u0F37\u0F39\u0F3E\u0F3F\u0F71-\u0F84\u0F86\u0F87\u0F8D-\u0F97\u0F99-\u0FBC\u0FC6\u102B-\u103E\u1040-\u1049\u1056-\u1059\u105E-\u1060\u1062-\u1064\u1067-\u106D\u1071-\u1074\u1082-\u108D\u108F-\u109D\u135D-\u135F\u1369-\u1371\u1712-\u1715\u1732-\u1734\u1752\u1753\u1772\u1773\u17B4-\u17D3\u17DD\u17E0-\u17E9\u180B-\u180D\u180F-\u1819\u18A9\u1920-\u192B\u1930-\u193B\u1946-\u194F\u19D0-\u19DA\u1A17-\u1A1B\u1A55-\u1A5E\u1A60-\u1A7C\u1A7F-\u1A89\u1A90-\u1A99\u1AB0-\u1ABD\u1ABF-\u1ADD\u1AE0-\u1AEB\u1B00-\u1B04\u1B34-\u1B44\u1B50-\u1B59\u1B6B-\u1B73\u1B80-\u1B82\u1BA1-\u1BAD\u1BB0-\u1BB9\u1BE6-\u1BF3\u1C24-\u1C37\u1C40-\u1C49\u1C50-\u1C59\u1CD0-\u1CD2\u1CD4-\u1CE8\u1CED\u1CF4\u1CF7-\u1CF9\u1DC0-\u1DFF\u200C\u200D\u203F\u2040\u2054\u20D0-\u20DC\u20E1\u20E5-\u20F0\u2CEF-\u2CF1\u2D7F\u2DE0-\u2DFF\u302A-\u302F\u3099\u309A\u30FB\uA620-\uA629\uA66F\uA674-\uA67D\uA69E\uA69F\uA6F0\uA6F1\uA802\uA806\uA80B\uA823-\uA827\uA82C\uA880\uA881\uA8B4-\uA8C5\uA8D0-\uA8D9\uA8E0-\uA8F1\uA8FF-\uA909\uA926-\uA92D\uA947-\uA953\uA980-\uA983\uA9B3-\uA9C0\uA9D0-\uA9D9\uA9E5\uA9F0-\uA9F9\uAA29-\uAA36\uAA43\uAA4C\uAA4D\uAA50-\uAA59\uAA7B-\uAA7D\uAAB0\uAAB2-\uAAB4\uAAB7\uAAB8\uAABE\uAABF\uAAC1\uAAEB-\uAAEF\uAAF5\uAAF6\uABE3-\uABEA\uABEC\uABED\uABF0-\uABF9\uFB1E\uFE00-\uFE0F\uFE20-\uFE2F\uFE33\uFE34\uFE4D-\uFE4F\uFF10-\uFF19\uFF3F\uFF65",
    kr = new RegExp("[" + vt + "]"),
    Tr = new RegExp("[" + vt + Ln + "]");
  vt = Ln = null;
  var Mn = [
      0, 11, 2, 25, 2, 18, 2, 1, 2, 14, 3, 13, 35, 122, 70, 52, 268, 28, 4, 48,
      48, 31, 14, 29, 6, 37, 11, 29, 3, 35, 5, 7, 2, 4, 43, 157, 19, 35, 5, 35,
      5, 39, 9, 51, 13, 10, 2, 14, 2, 6, 2, 1, 2, 10, 2, 14, 2, 6, 2, 1, 4, 51,
      13, 310, 10, 21, 11, 7, 25, 5, 2, 41, 2, 8, 70, 5, 3, 0, 2, 43, 2, 1, 4,
      0, 3, 22, 11, 22, 10, 30, 66, 18, 2, 1, 11, 21, 11, 25, 7, 25, 39, 55, 7,
      1, 65, 0, 16, 3, 2, 2, 2, 28, 43, 28, 4, 28, 36, 7, 2, 27, 28, 53, 11, 21,
      11, 18, 14, 17, 111, 72, 56, 50, 14, 50, 14, 35, 39, 27, 10, 22, 251, 41,
      7, 1, 17, 5, 57, 28, 11, 0, 9, 21, 43, 17, 47, 20, 28, 22, 13, 52, 58, 1,
      3, 0, 14, 44, 33, 24, 27, 35, 30, 0, 3, 0, 9, 34, 4, 0, 13, 47, 15, 3, 22,
      0, 2, 0, 36, 17, 2, 24, 20, 1, 64, 6, 2, 0, 2, 3, 2, 14, 2, 9, 8, 46, 39,
      7, 3, 1, 3, 21, 2, 6, 2, 1, 2, 4, 4, 0, 19, 0, 13, 4, 31, 9, 2, 0, 3, 0,
      2, 37, 2, 0, 26, 0, 2, 0, 45, 52, 19, 3, 21, 2, 31, 47, 21, 1, 2, 0, 185,
      46, 42, 3, 37, 47, 21, 0, 60, 42, 14, 0, 72, 26, 38, 6, 186, 43, 117, 63,
      32, 7, 3, 0, 3, 7, 2, 1, 2, 23, 16, 0, 2, 0, 95, 7, 3, 38, 17, 0, 2, 0,
      29, 0, 11, 39, 8, 0, 22, 0, 12, 45, 20, 0, 19, 72, 200, 32, 32, 8, 2, 36,
      18, 0, 50, 29, 113, 6, 2, 1, 2, 37, 22, 0, 26, 5, 2, 1, 2, 31, 15, 0, 24,
      43, 261, 18, 16, 0, 2, 12, 2, 33, 125, 0, 80, 921, 103, 110, 18, 195,
      2637, 96, 16, 1071, 18, 5, 26, 3994, 6, 582, 6842, 29, 1763, 568, 8, 30,
      18, 78, 18, 29, 19, 47, 17, 3, 32, 20, 6, 18, 433, 44, 212, 63, 33, 24, 3,
      24, 45, 74, 6, 0, 67, 12, 65, 1, 2, 0, 15, 4, 10, 7381, 42, 31, 98, 114,
      8702, 3, 2, 6, 2, 1, 2, 290, 16, 0, 30, 2, 3, 0, 15, 3, 9, 395, 2309, 106,
      6, 12, 4, 8, 8, 9, 5991, 84, 2, 70, 2, 1, 3, 0, 3, 1, 3, 3, 2, 11, 2, 0,
      2, 6, 2, 64, 2, 3, 3, 7, 2, 6, 2, 27, 2, 3, 2, 4, 2, 0, 4, 6, 2, 339, 3,
      24, 2, 24, 2, 30, 2, 24, 2, 30, 2, 24, 2, 30, 2, 24, 2, 30, 2, 24, 2, 7,
      1845, 30, 7, 5, 262, 61, 147, 44, 11, 6, 17, 0, 322, 29, 19, 43, 485, 27,
      229, 29, 3, 0, 208, 30, 2, 2, 2, 1, 2, 6, 3, 4, 10, 1, 225, 6, 2, 3, 2, 1,
      2, 14, 2, 196, 60, 67, 8, 0, 1205, 3, 2, 26, 2, 1, 2, 0, 3, 0, 2, 9, 2, 3,
      2, 0, 2, 0, 7, 0, 5, 0, 2, 0, 2, 0, 2, 2, 2, 1, 2, 0, 3, 0, 2, 0, 2, 0, 2,
      0, 2, 0, 2, 1, 2, 0, 3, 3, 2, 6, 2, 3, 2, 3, 2, 0, 2, 9, 2, 16, 6, 2, 2,
      4, 2, 16, 4421, 42719, 33, 4381, 3, 5773, 3, 7472, 16, 621, 2467, 541,
      1507, 4938, 6, 8489,
    ],
    Sr = [
      509, 0, 227, 0, 150, 4, 294, 9, 1368, 2, 2, 1, 6, 3, 41, 2, 5, 0, 166, 1,
      574, 3, 9, 9, 7, 9, 32, 4, 318, 1, 78, 5, 71, 10, 50, 3, 123, 2, 54, 14,
      32, 10, 3, 1, 11, 3, 46, 10, 8, 0, 46, 9, 7, 2, 37, 13, 2, 9, 6, 1, 45, 0,
      13, 2, 49, 13, 9, 3, 2, 11, 83, 11, 7, 0, 3, 0, 158, 11, 6, 9, 7, 3, 56,
      1, 2, 6, 3, 1, 3, 2, 10, 0, 11, 1, 3, 6, 4, 4, 68, 8, 2, 0, 3, 0, 2, 3, 2,
      4, 2, 0, 15, 1, 83, 17, 10, 9, 5, 0, 82, 19, 13, 9, 214, 6, 3, 8, 28, 1,
      83, 16, 16, 9, 82, 12, 9, 9, 7, 19, 58, 14, 5, 9, 243, 14, 166, 9, 71, 5,
      2, 1, 3, 3, 2, 0, 2, 1, 13, 9, 120, 6, 3, 6, 4, 0, 29, 9, 41, 6, 2, 3, 9,
      0, 10, 10, 47, 15, 199, 7, 137, 9, 54, 7, 2, 7, 17, 9, 57, 21, 2, 13, 123,
      5, 4, 0, 2, 1, 2, 6, 2, 0, 9, 9, 49, 4, 2, 1, 2, 4, 9, 9, 55, 9, 266, 3,
      10, 1, 2, 0, 49, 6, 4, 4, 14, 10, 5350, 0, 7, 14, 11465, 27, 2343, 9, 87,
      9, 39, 4, 60, 6, 26, 9, 535, 9, 470, 0, 2, 54, 8, 3, 82, 0, 12, 1, 19628,
      1, 4178, 9, 519, 45, 3, 22, 543, 4, 4, 5, 9, 7, 3, 6, 31, 3, 149, 2, 1418,
      49, 513, 54, 5, 49, 9, 0, 15, 0, 23, 4, 2, 14, 1361, 6, 2, 16, 3, 6, 2, 1,
      2, 4, 101, 0, 161, 6, 10, 9, 357, 0, 62, 13, 499, 13, 245, 1, 2, 9, 233,
      0, 3, 0, 8, 1, 6, 0, 475, 6, 110, 6, 6, 9, 4759, 9, 787719, 239,
    ];
  function It(t, e) {
    let n = 65536;
    for (let i = 0, r = e.length; i < r; i += 2) {
      if (((n += e[i]), n > t)) return !1;
      if (((n += e[i + 1]), n >= t)) return !0;
    }
    return !1;
  }
  function _n(t) {
    return t < 65
      ? t === 36
      : t <= 90
        ? !0
        : t < 97
          ? t === 95
          : t <= 122
            ? !0
            : t <= 65535
              ? t >= 170 && kr.test(String.fromCharCode(t))
              : It(t, Mn);
  }
  function Un(t) {
    return t < 48
      ? t === 36
      : t < 58
        ? !0
        : t < 65
          ? !1
          : t <= 90
            ? !0
            : t < 97
              ? t === 95
              : t <= 122
                ? !0
                : t <= 65535
                  ? t >= 170 && Tr.test(String.fromCharCode(t))
                  : It(t, Mn) || It(t, Sr);
  }
  function $r(t) {
    let e = !0;
    for (let n = 0; n < t.length; n++) {
      let i = t.charCodeAt(n);
      if ((i & 64512) === 55296 && n + 1 < t.length) {
        let r = t.charCodeAt(++n);
        (r & 64512) === 56320 && (i = 65536 + ((i & 1023) << 10) + (r & 1023));
      }
      if (e) {
        if (((e = !1), !_n(i))) return !1;
      } else if (!Un(i)) return !1;
    }
    return !e;
  }
});
var Vn = be((ge) => {
  "use strict";
  Object.defineProperty(ge, "__esModule", { value: !0 });
  ge.isKeyword = Ar;
  ge.isReservedWord = xn;
  ge.isStrictBindOnlyReservedWord = Wn;
  ge.isStrictBindReservedWord = Pr;
  ge.isStrictReservedWord = Jn;
  var Ct = {
      keyword: [
        "break",
        "case",
        "catch",
        "continue",
        "debugger",
        "default",
        "do",
        "else",
        "finally",
        "for",
        "function",
        "if",
        "return",
        "switch",
        "throw",
        "try",
        "var",
        "const",
        "while",
        "with",
        "new",
        "this",
        "super",
        "class",
        "extends",
        "export",
        "import",
        "null",
        "true",
        "false",
        "in",
        "instanceof",
        "typeof",
        "void",
        "delete",
      ],
      strict: [
        "implements",
        "interface",
        "let",
        "package",
        "private",
        "protected",
        "public",
        "static",
        "yield",
      ],
      strictBind: ["eval", "arguments"],
    },
    br = new Set(Ct.keyword),
    Nr = new Set(Ct.strict),
    Rr = new Set(Ct.strictBind);
  function xn(t, e) {
    return (e && t === "await") || t === "enum";
  }
  function Jn(t, e) {
    return xn(t, e) || Nr.has(t);
  }
  function Wn(t) {
    return Rr.has(t);
  }
  function Pr(t, e) {
    return Jn(t, e) || Wn(t);
  }
  function Ar(t) {
    return br.has(t);
  }
});
var Gn = be((Z) => {
  "use strict";
  Object.defineProperty(Z, "__esModule", { value: !0 });
  Object.defineProperty(Z, "isIdentifierChar", {
    enumerable: !0,
    get: function () {
      return wt.isIdentifierChar;
    },
  });
  Object.defineProperty(Z, "isIdentifierName", {
    enumerable: !0,
    get: function () {
      return wt.isIdentifierName;
    },
  });
  Object.defineProperty(Z, "isIdentifierStart", {
    enumerable: !0,
    get: function () {
      return wt.isIdentifierStart;
    },
  });
  Object.defineProperty(Z, "isKeyword", {
    enumerable: !0,
    get: function () {
      return Fe.isKeyword;
    },
  });
  Object.defineProperty(Z, "isReservedWord", {
    enumerable: !0,
    get: function () {
      return Fe.isReservedWord;
    },
  });
  Object.defineProperty(Z, "isStrictBindOnlyReservedWord", {
    enumerable: !0,
    get: function () {
      return Fe.isStrictBindOnlyReservedWord;
    },
  });
  Object.defineProperty(Z, "isStrictBindReservedWord", {
    enumerable: !0,
    get: function () {
      return Fe.isStrictBindReservedWord;
    },
  });
  Object.defineProperty(Z, "isStrictReservedWord", {
    enumerable: !0,
    get: function () {
      return Fe.isStrictReservedWord;
    },
  });
  var wt = jn(),
    Fe = Vn();
});
var ti = be((Le) => {
  "use strict";
  Object.defineProperty(Le, "__esModule", { value: !0 });
  var Dt = Bn(),
    Xn = Fn(),
    Hn = Gn();
  function Ir() {
    return typeof process == "object" &&
      (process.env.FORCE_COLOR === "0" || process.env.FORCE_COLOR === "false")
      ? !1
      : Dt.isColorSupported;
  }
  var Ke = (t, e) => (n) => t(e(n));
  function Kn(t) {
    return {
      keyword: t.cyan,
      capitalized: t.yellow,
      jsxIdentifier: t.yellow,
      punctuator: t.yellow,
      number: t.magenta,
      string: t.green,
      regex: t.magenta,
      comment: t.gray,
      invalid: Ke(Ke(t.white, t.bgRed), t.bold),
      gutter: t.gray,
      marker: Ke(t.red, t.bold),
      message: Ke(t.red, t.bold),
      reset: t.reset,
    };
  }
  var vr = Kn(Dt.createColors(!0)),
    Cr = Kn(Dt.createColors(!1));
  function Qn(t) {
    return t ? vr : Cr;
  }
  var wr = new Set(["as", "async", "from", "get", "of", "set"]),
    Dr = /\r\n|[\n\r\u2028\u2029]/,
    Or = /^[()[\]{}]$/,
    Yn,
    Br = /^[a-z][\w-]*$/i,
    Fr = function (t, e, n) {
      if (t.type === "name") {
        let i = t.value;
        if (Hn.isKeyword(i) || Hn.isStrictReservedWord(i, !0) || wr.has(i))
          return "keyword";
        if (Br.test(i) && (n[e - 1] === "<" || n.slice(e - 2, e) === "</"))
          return "jsxIdentifier";
        let r = String.fromCodePoint(i.codePointAt(0));
        if (r !== r.toLowerCase()) return "capitalized";
      }
      return t.type === "punctuator" && Or.test(t.value)
        ? "bracket"
        : t.type === "invalid" && (t.value === "@" || t.value === "#")
          ? "punctuator"
          : t.type;
    };
  Yn = function* (t) {
    let e;
    for (; (e = Xn.default.exec(t));) {
      let n = Xn.matchToToken(e);
      yield { type: Fr(n, e.index, t), value: n.value };
    }
  };
  function Zn(t) {
    if (t === "") return "";
    let e = Qn(!0),
      n = "";
    for (let { type: i, value: r } of Yn(t))
      i in e
        ? (n += r.split(Dr).map((s) => e[i](s)).join(`
`))
        : (n += r);
    return n;
  }
  var qn = !1,
    zn = /\r\n|[\n\r\u2028\u2029]/;
  function Lr(t, e, n, i) {
    let r = Object.assign({ column: 0, line: -1 }, t.start),
      s = Object.assign({}, r, t.end),
      { linesAbove: o = 2, linesBelow: a = 3 } = n || {},
      c = r.line - i,
      p = r.column,
      u = s.line - i,
      d = s.column,
      l = Math.max(c - (o + 1), 0),
      m = Math.min(e.length, u + a);
    (c === -1 && (l = 0), u === -1 && (m = e.length));
    let f = u - c,
      h = {};
    if (f)
      for (let g = 0; g <= f; g++) {
        let E = g + c;
        if (!p) h[E] = !0;
        else if (g === 0) {
          let k = e[E - 1].length;
          h[E] = [p, k - p + 1];
        } else if (g === f) h[E] = [0, d];
        else {
          let k = e[E - g].length;
          h[E] = [0, k];
        }
      }
    else p === d ? (p ? (h[c] = [p, 0]) : (h[c] = !0)) : (h[c] = [p, d - p]);
    return { start: l, end: m, markerLines: h };
  }
  function ei(t, e, n = {}) {
    let i = n.forceColor || (Ir() && n.highlightCode),
      r = (n.startLine || 1) - 1,
      s = Qn(i),
      o = t.split(zn),
      { start: a, end: c, markerLines: p } = Lr(e, o, n, r),
      u = e.start && typeof e.start.column == "number",
      d = String(c + r).length,
      m = (i ? Zn(t) : t)
        .split(zn, c)
        .slice(a, c)
        .map((f, h) => {
          let g = a + 1 + h,
            k = ` ${` ${g + r}`.slice(-d)} |`,
            S = p[g],
            $ = !p[g + 1];
          if (S) {
            let T = "";
            if (Array.isArray(S)) {
              let y = f.slice(0, Math.max(S[0] - 1, 0)).replace(/[^\t]/g, " "),
                w = S[1] || 1;
              ((T = [
                `
 `,
                s.gutter(k.replace(/\d/g, " ")),
                " ",
                y,
                s.marker("^").repeat(w),
              ].join("")),
                $ && n.message && (T += " " + s.message(n.message)));
            }
            return [
              s.marker(">"),
              s.gutter(k),
              f.length > 0 ? ` ${f}` : "",
              T,
            ].join("");
          } else return ` ${s.gutter(k)}${f.length > 0 ? ` ${f}` : ""}`;
        }).join(`
`);
    return (
      n.message &&
        !u &&
        (m = `${" ".repeat(d + 1)}${n.message}
${m}`),
      i ? s.reset(m) : m
    );
  }
  function Mr(t, e, n, i = {}) {
    if (!qn) {
      qn = !0;
      let s =
        "Passing lineNumber and colNumber is deprecated to @babel/code-frame. Please use `codeFrameColumns`.";
      if (process.emitWarning) process.emitWarning(s, "DeprecationWarning");
      else {
        let o = new Error(s);
        ((o.name = "DeprecationWarning"), console.warn(new Error(s)));
      }
    }
    return ((n = Math.max(n, 0)), ei(t, { start: { column: n, line: e } }, i));
  }
  Le.codeFrameColumns = ei;
  Le.default = Mr;
  Le.highlight = Zn;
});
var ni = yr(ti(), 1),
  N = class extends Error {
    span;
    source;
    rawMessage;
    constructor(e, n, i) {
      let r = n ? `${e} at line ${n.start.line}, col ${n.start.column}` : e;
      (super(r),
        (this.name = "FunkScriptError"),
        (this.rawMessage = e),
        (this.span = n),
        (this.source = i),
        Object.setPrototypeOf(this, new.target.prototype));
    }
    format(e = this.source ?? "", n) {
      if (!this.span || !e) return this.message;
      let i = _r(
        e,
        {
          start: { line: this.span.start.line, column: this.span.start.column },
          end: this.span.end
            ? { line: this.span.end.line, column: this.span.end.column }
            : void 0,
        },
        { highlightCode: n?.highlightCode ?? !1, message: this.rawMessage },
      );
      return i
        ? `${this.name}: ${this.rawMessage} at line ${this.span.start.line}, col ${this.span.start.column}

${i}`
        : this.message;
    }
  },
  Me = class extends N {};
function _r(t, e, n) {
  try {
    return (0, ni.codeFrameColumns)(t, e, n);
  } catch (i) {
    return (i instanceof RangeError || i instanceof TypeError, void 0);
  }
}
var Ee = {
    and: "and",
    default: "default",
    effect: "effect",
    error: "error",
    export: "export",
    false: "false",
    from: "from",
    import: "import",
    js: "js",
    match: "match",
    catch: "catch",
    mut: "mut",
    not: "not",
    or: "or",
    par: "par",
    schema: "schema",
    service: "service",
    true: "true",
    ts: "ts",
    when: "when",
  },
  _e = {
    fn: "FunkScript functions use the arrow syntax: 'name = (args) => body'.",
    extern:
      "FunkScript has retired 'extern service'. Declare interfaces using 'service Name = { ... }' and implement them in a Layer using 'js' for foreign calls.",
    let: "FunkScript has no 'let'; use 'name = value' for immutable bindings, or 'mut name = value' for local mutable drafts.",
    var: "FunkScript has no 'var'; use 'name = value' for immutable bindings, or 'mut name = value' for local mutable drafts.",
    const: "FunkScript bindings are const by default; write 'name = value'.",
    function: "FunkScript functions use the arrow syntax: '(args) => body'.",
    class:
      "FunkScript has no classes; use 'schema' for data, 'error' for errors, and 'service' for services.",
    return:
      "FunkScript uses '=> value' for explicit returns in function and effect blocks; replace 'return x' with '=> x'. See docs/syntax.md#311-explicit-returns-and-conditional-execution.",
    throw:
      "FunkScript has no 'throw'; recoverable failures use Effect typed errors, and defects use 'Effect.die' or '|> orDie'.",
    try: "FunkScript has no 'try/catch'; use typed errors in the E channel or 'Effect.tryPromise'.",
    finally:
      "Use 'Effect.ensuring' or 'Effect.acquireRelease' for deterministic finalizers.",
    async: "FunkScript has no 'async/await'; use 'effect' blocks with '<-'.",
    await:
      "FunkScript has no 'await'; execute effects inside 'effect' blocks using '<-'.",
    null: "FunkScript has no 'null'; use Option.none() or Option<T> for optional values.",
    undefined:
      "FunkScript has no 'undefined'; use Option<T> or explicit types.",
    if: "FunkScript has no 'if'; use 'match' for both pattern matching and boolean branching.",
    else: "FunkScript has no 'else'; use '| _ =>' in 'match'.",
    switch: "FunkScript has no 'switch'; use 'match'.",
    for: "FunkScript has no 'for' loops; use Array pipelines (map, filter) or Effect.forEach.",
    while:
      "FunkScript has no 'while' loops; use Effect.repeat, Schedule, or recursion.",
    type: "FunkScript replaces 'type' with 'schema' (export schema Name = ...).",
    data: "FunkScript uses 'schema' for all data modeling and tagged unions.",
    interface: "FunkScript has no 'interface'; use 'schema' or 'service'.",
  },
  se = {
    "&&": "FunkScript logical AND is 'and'.",
    "||": "FunkScript logical OR is 'or'.",
    "!": "FunkScript logical NOT is 'not'.",
    "==": "FunkScript equality uses '#=' for value equality or '@=' for reference identity.",
    "!=": "FunkScript inequality uses '#!' for value inequality or '@!' for reference identity.",
    "===": "FunkScript reference identity uses '@='.",
    "!==": "FunkScript reference inequality uses '@!'.",
    "??": "FunkScript has no nullish coalescing; model absence with Option instead.",
    ";": "FunkScript uses newlines instead of semicolons; remove ';'.",
    "++": "FunkScript has no '++'; use 'mut' with 'x = x + 1' or immutable pipelines.",
    "--": "FunkScript has no '--'; use 'mut' with 'x = x - 1' or immutable pipelines.",
    ":=": "FunkScript binds with '=' ('name = value' or 'mut name = value'), not ':='.",
  };
var ii = 4,
  ri = /^\p{ID_Start}$/u,
  si = /^\p{ID_Continue}$/u,
  Ur = /^\p{Lu}$/u,
  jr = (t) => String.fromCodePoint(t.codePointAt(0) ?? 0),
  xr = new Set(["and", "or"]),
  L = class extends N {
    constructor(e, n) {
      (super(e, n), (this.name = "LexerError"));
    }
  },
  Ne = class {
    constructor(e, n = "<anonymous>", i) {
      this.source = e;
      this.filename = n;
      typeof i == "boolean"
        ? (this.isFunx = i)
        : i && typeof i.jsx == "boolean"
          ? (this.isFunx = i.jsx)
          : (this.isFunx = this.filename.endsWith(".funx"));
    }
    source;
    filename;
    offset = 0;
    line = 1;
    column = 1;
    indentStack = [0];
    parenLevel = 0;
    bracketLevel = 0;
    braceStack = [];
    isImportBrace() {
      for (let e = this.tokens.length - 1; e >= 0; e--) {
        let n = this.tokens[e].type;
        if (n === "import") return !0;
        if (n === "NEWLINE" || n === "{") return !1;
      }
      return !1;
    }
    isBlockBrace() {
      let e = this.tokens[this.tokens.length - 1];
      if (!e) return !1;
      if (
        e.type === "effect" ||
        e.type === "par" ||
        e.type === "=>" ||
        e.type === ")"
      )
        return !0;
      for (let n = this.tokens.length - 1; n >= 0; n--) {
        let i = this.tokens[n].type;
        if (i === "NEWLINE" || i === "INDENT" || i === "DEDENT" || i === "{")
          break;
        if (i === "when") return !0;
      }
      return !1;
    }
    jsxStack = [];
    isFunx;
    tokens = [];
    atLineStart = !0;
    tokenize() {
      if (this.offset === 0 && this.source.startsWith("#!")) {
        for (
          ;
          !this.isAtEnd() &&
          this.peek() !==
            `
`;
        )
          this.advance();
        !this.isAtEnd() &&
          this.peek() ===
            `
` &&
          (this.advance(),
          this.line++,
          (this.column = 1),
          (this.atLineStart = !0));
      }
      for (
        ;
        !this.isAtEnd() &&
        (this.atLineStart && this.handleIndentation(), !this.isAtEnd());
      ) {
        if (
          this.isFunx &&
          this.jsxStack.length > 0 &&
          !this.braceStack.includes("interpolation")
        ) {
          let n = this.jsxStack[this.jsxStack.length - 1];
          if (n.kind === "children") {
            this.readJsxChildren();
            continue;
          } else if (n.kind === "tag" || n.kind === "closing_tag") {
            this.readJsxTag(n);
            continue;
          }
        }
        let e = this.peek();
        if (e === " " || e === "	") {
          this.advance();
          continue;
        }
        if (
          e === "\r" ||
          e ===
            `
`
        ) {
          this.advanceNewline();
          continue;
        }
        if (this.matchAhead("&&")) throw new L(se["&&"], this.currentSpan(2));
        if (this.matchAhead("||")) throw new L(se["||"], this.currentSpan(2));
        if (this.matchAhead("#=")) {
          this.emitToken("#=", "#=", 2);
          continue;
        }
        if (this.matchAhead("#!")) {
          this.emitToken("#!", "#!", 2);
          continue;
        }
        if (this.matchAhead("@=")) {
          this.emitToken("@=", "@=", 2);
          continue;
        }
        if (this.matchAhead("@!")) {
          this.emitToken("@!", "@!", 2);
          continue;
        }
        if (this.matchAhead("===") || this.matchAhead("!==")) {
          let n = this.source.slice(this.offset, this.offset + 3);
          throw new L(se[n], this.currentSpan(3));
        }
        if (this.matchAhead("==") || this.matchAhead("!=")) {
          let n = this.source.slice(this.offset, this.offset + 2);
          throw new L(se[n], this.currentSpan(2));
        }
        if (this.matchAhead("//")) {
          this.skipComment();
          continue;
        }
        if (this.matchAhead("???")) {
          this.emitToken("???", "???", 3);
          continue;
        }
        if (this.matchAhead("...")) {
          this.emitToken("...", "...", 3);
          continue;
        }
        if (this.matchAhead("=>")) {
          this.emitToken("=>", "=>", 2);
          continue;
        }
        if (this.matchAhead("<-")) {
          this.emitToken("<-", "<-", 2);
          continue;
        }
        if (this.matchAhead("|>>")) {
          this.emitToken("|>>", "|>>", 3);
          continue;
        }
        if (this.matchAhead("|>")) {
          this.emitToken("|>", "|>", 2);
          continue;
        }
        if (this.matchAhead("**")) {
          this.emitToken("**", "**", 2);
          continue;
        }
        if (this.matchAhead("??")) throw new L(se["??"], this.currentSpan(2));
        if (
          this.matchAhead("++") ||
          this.matchAhead("--") ||
          this.matchAhead(":=")
        ) {
          let n = this.source.slice(this.offset, this.offset + 2);
          throw new L(se[n], this.currentSpan(2));
        }
        if (e === '"') {
          this.scanStringSegment(!1);
          continue;
        }
        if (e === "`") {
          this.scanTemplateSegment(!1);
          continue;
        }
        if (this.isDigit(e)) {
          this.readNumber();
          continue;
        }
        if (this.isAlpha(this.peekCodePoint()) || this.peek() === "_") {
          this.readIdentifierOrKeyword();
          continue;
        }
        switch (e) {
          case "=":
            this.emitToken("=", "=", 1);
            break;
          case "|":
            this.emitToken("|", "|", 1);
            break;
          case "&":
            this.emitToken("&", "&", 1);
            break;
          case "+":
            this.emitToken("+", "+", 1);
            break;
          case "-":
            this.emitToken("-", "-", 1);
            break;
          case "*":
            this.emitToken("*", "*", 1);
            break;
          case "/":
            this.emitToken("/", "/", 1);
            break;
          case "%":
            this.emitToken("%", "%", 1);
            break;
          case "?":
            this.emitToken("?", "?", 1);
            break;
          case ":":
            this.emitToken(":", ":", 1);
            break;
          case ",":
            this.emitToken(",", ",", 1);
            break;
          case ".":
            this.emitToken(".", ".", 1);
            break;
          case "(":
            (this.parenLevel++, this.emitToken("(", "(", 1));
            break;
          case ")":
            (this.parenLevel > 0 && this.parenLevel--,
              this.emitToken(")", ")", 1));
            break;
          case "[":
            (this.bracketLevel++, this.emitToken("[", "[", 1));
            break;
          case "]":
            (this.bracketLevel > 0 && this.bracketLevel--,
              this.emitToken("]", "]", 1));
            break;
          case "{":
            (this.braceStack.push(
              this.isImportBrace()
                ? "import"
                : this.isBlockBrace()
                  ? "block"
                  : "record",
            ),
              this.emitToken("{", "{", 1));
            break;
          case "}":
            this.braceStack.length > 0 &&
            this.braceStack[this.braceStack.length - 1] ===
              "template_interpolation"
              ? (this.braceStack.pop(),
                this.emitToken("INTERPOLATION_END", "}", 1),
                this.scanTemplateSegment(!0))
              : this.braceStack.length > 0 &&
                  this.braceStack[this.braceStack.length - 1] ===
                    "interpolation"
                ? (this.braceStack.pop(),
                  this.emitToken("INTERPOLATION_END", "}", 1),
                  this.scanStringSegment(!0))
                : this.braceStack.length > 0 &&
                    this.braceStack[this.braceStack.length - 1] === "jsx_expr"
                  ? (this.braceStack.pop(),
                    this.jsxStack.length > 0 &&
                      this.jsxStack[this.jsxStack.length - 1].kind === "expr" &&
                      this.jsxStack.pop(),
                    this.emitToken("}", "}", 1))
                  : (this.braceStack.length > 0 && this.braceStack.pop(),
                    this.emitToken("}", "}", 1));
            break;
          case "<":
            if (this.isFunx && this.matchAhead("</") && this.isInJsxChildren())
              (this.emitToken("JSX_CLOSING_TAG_OPEN", "</", 2),
                this.jsxStack.push({ kind: "closing_tag", hasTagName: !1 }));
            else if (this.isJsxTagStart())
              (this.emitToken("JSX_TAG_OPEN", "<", 1),
                this.jsxStack.push({ kind: "tag", hasTagName: !1 }));
            else {
              let i = this.matchAhead("<=");
              this.emitToken(i ? "<=" : "<", i ? "<=" : "<", i ? 2 : 1);
            }
            break;
          case ">":
            let n = this.matchAhead(">=");
            this.emitToken(n ? ">=" : ">", n ? ">=" : ">", n ? 2 : 1);
            break;
          case "!":
            throw new L(se["!"], this.currentSpan(1));
          case ";":
            throw new L(se[";"], this.currentSpan(1));
          default:
            throw new L(`Unexpected character '${e}'`, this.currentSpan(1));
        }
      }
      for (; this.indentStack.length > 1;)
        (this.indentStack.pop(),
          this.tokens.push({
            type: "DEDENT",
            value: "",
            span: this.currentSpan(0),
          }));
      return (
        this.tokens.push({ type: "EOF", value: "", span: this.currentSpan(0) }),
        this.tokens
      );
    }
    handleIndentation() {
      if (
        this.bracketLevel > 0 ||
        this.braceStack[this.braceStack.length - 1] === "import" ||
        this.isInJsxChildrenOrTag()
      ) {
        this.atLineStart = !1;
        return;
      }
      this.processLineIndentation(!0);
    }
    handleContinuationIndentation() {
      this.processLineIndentation(!1);
    }
    processLineIndentation(e) {
      let n = 0,
        i = this.currentPosition();
      for (; !this.isAtEnd();) {
        let s = this.peek();
        if (s === " ") (n++, this.advance());
        else if (s === "	") ((n += ii - (n % ii)), this.advance());
        else break;
      }
      if (
        this.peek() === "\r" ||
        this.peek() ===
          `
` ||
        this.matchAhead("//") ||
        this.isAtEnd()
      ) {
        this.atLineStart = !1;
        return;
      }
      this.atLineStart = !1;
      let r = this.indentStack[this.indentStack.length - 1];
      if (e && n > r)
        (this.indentStack.push(n),
          this.tokens.push({
            type: "INDENT",
            value: " ".repeat(n),
            span: { start: i, end: this.currentPosition() },
          }));
      else if (n < r) {
        if (!this.indentStack.includes(n))
          throw new L(
            `Indentation does not match an open block: found ${n} columns; expected one of ${this.indentStack.join(", ")}. Align this line with an existing block; tabs use 4-column stops.`,
            { start: i, end: this.currentPosition() },
          );
        for (
          ;
          this.indentStack.length > 1 &&
          this.indentStack[this.indentStack.length - 1] > n;
        )
          (this.indentStack.pop(),
            this.tokens.push({
              type: "DEDENT",
              value: "",
              span: { start: i, end: this.currentPosition() },
            }));
      }
    }
    advanceNewline() {
      let e = this.currentPosition();
      if (
        (this.peek() === "\r" && this.advance(),
        this.peek() ===
          `
` && this.advance(),
        this.line++,
        (this.column = 1),
        (this.atLineStart = !0),
        this.isLeadingContinuation())
      ) {
        (this.handleContinuationIndentation(), (this.atLineStart = !1));
        return;
      }
      if (this.hasTrailingContinuation()) {
        this.atLineStart = !1;
        return;
      }
      let n = this.tokens[this.tokens.length - 1];
      n &&
        n.type !== "NEWLINE" &&
        n.type !== "INDENT" &&
        this.tokens.push({
          type: "NEWLINE",
          value: `
`,
          span: { start: e, end: this.currentPosition() },
        });
    }
    hasTrailingContinuation() {
      for (let e = this.tokens.length - 1; e >= 0; e -= 1) {
        let n = this.tokens[e].type;
        return n === "NEWLINE" || n === "INDENT" || n === "DEDENT"
          ? !1
          : xr.has(n);
      }
      return !1;
    }
    isLeadingContinuation() {
      let e = this.offset;
      for (
        ;
        e < this.source.length &&
        (this.source[e] === " " || this.source[e] === "	");
      )
        e++;
      for (let n of ["and", "or"])
        if (
          this.source.startsWith(n, e) &&
          !this.isIdentifierPartAt(e + n.length)
        )
          return !0;
      if (this.source.startsWith("|>", e) || this.source.startsWith("|>>", e))
        return !0;
      if (this.source[e] === ".") {
        if (this.source.startsWith("...", e)) return !1;
        let n = this.source.codePointAt(e + 1);
        return n !== void 0 && ri.test(String.fromCodePoint(n));
      }
      return !1;
    }
    isIdentifierPartAt(e) {
      let n = this.source.codePointAt(e);
      return n !== void 0 && si.test(String.fromCodePoint(n));
    }
    scanStringSegment(e) {
      let n = this.currentPosition();
      e || this.advance();
      let i = "";
      for (; !this.isAtEnd() && this.peek() !== '"';) {
        let r = this.peek();
        if (
          r ===
            `
` ||
          r === "\r"
        )
          throw new L("Unterminated string literal (newline in string)", {
            start: n,
            end: this.currentPosition(),
          });
        if (r === "\\") {
          if ((this.advance(), this.isAtEnd())) break;
          let s = this.advance();
          s === "n"
            ? (i += `
`)
            : s === "t"
              ? (i += "	")
              : s === "r"
                ? (i += "\r")
                : s === '"'
                  ? (i += '"')
                  : s === "\\"
                    ? (i += "\\")
                    : s === "{"
                      ? (i += "{")
                      : (i += "\\" + s);
          continue;
        }
        if (r === "{") {
          (this.isFunx &&
            this.jsxStack.length > 0 &&
            this.jsxStack[this.jsxStack.length - 1].kind === "tag" &&
            i.endsWith("$") &&
            (i = i.slice(0, -1)),
            i.length > 0 &&
              (this.tokens.push({
                type: "STRING_PART",
                value: i,
                span: { start: n, end: this.currentPosition() },
              }),
              (i = "")),
            this.advance(),
            this.braceStack.push("interpolation"),
            this.tokens.push({
              type: "INTERPOLATION_START",
              value: "{",
              span: this.currentSpan(1),
            }));
          return;
        }
        i += this.advance();
      }
      if (this.isAtEnd())
        throw new L("Unterminated string literal", {
          start: n,
          end: this.currentPosition(),
        });
      (this.advance(),
        e
          ? i.length > 0 &&
            this.tokens.push({
              type: "STRING_PART",
              value: i,
              span: { start: n, end: this.currentPosition() },
            })
          : this.tokens.push({
              type: "STRING",
              value: i,
              span: { start: n, end: this.currentPosition() },
            }));
    }
    scanTemplateSegment(e) {
      let n = this.currentPosition();
      e || this.advance();
      let i = "";
      for (; !this.isAtEnd() && this.peek() !== "`";) {
        let r = this.peek();
        if (r === "\\") {
          if ((this.advance(), this.isAtEnd())) break;
          let o = this.advance();
          o === "`"
            ? (i += "\\`")
            : o === "\\"
              ? (i += "\\\\")
              : o === "$"
                ? (i += "\\$")
                : o === "{"
                  ? (i += "\\{")
                  : (i += "\\" + o);
          continue;
        }
        if ((r === "$" && this.peekAhead(1) === "{") || r === "{") {
          let o = r === "$";
          (i.length > 0 &&
            (this.tokens.push({
              type: "TEMPLATE_PART",
              value: i,
              span: { start: n, end: this.currentPosition() },
            }),
            (i = "")),
            o && this.advance(),
            this.advance(),
            this.braceStack.push("template_interpolation"),
            this.tokens.push({
              type: "INTERPOLATION_START",
              value: "{",
              span: this.currentSpan(o ? 2 : 1),
            }));
          return;
        }
        let s = this.advance();
        (s ===
          `
` && (this.line++, (this.column = 1)),
          (i += s));
      }
      if (this.isAtEnd())
        throw new L("Unterminated template literal", {
          start: n,
          end: this.currentPosition(),
        });
      (this.advance(),
        this.tokens.push({
          type: e ? "TEMPLATE_PART" : "TEMPLATE_STRING",
          value: i,
          span: { start: n, end: this.currentPosition() },
        }));
    }
    readTsCode(e = "ts") {
      for (; this.peek() === " " || this.peek() === "	";) this.advance();
      let n = this.currentPosition();
      if (this.peek() !== "{")
        throw new L(`Expected '{ ... }' after '${e}'`, this.currentSpan(1));
      this.advance();
      let i = 1,
        r = "",
        s = null,
        o = !1,
        a = !1;
      for (; !this.isAtEnd() && i > 0;) {
        let d = this.advance(),
          l = this.peek();
        if (
          (d ===
            `
` && (this.line++, (this.column = 1), (o = !1)),
          o)
        ) {
          r += d;
          continue;
        }
        if (a) {
          ((r += d),
            d === "*" && l === "/" && ((r += this.advance()), (a = !1)));
          continue;
        }
        if (s) {
          if (((r += d), d === "\\")) {
            r += this.advance();
            continue;
          }
          d === s && (s = null);
          continue;
        }
        if (d === "/" && l === "/") {
          ((r += d + this.advance()), (o = !0));
          continue;
        }
        if (d === "/" && l === "*") {
          ((r += d + this.advance()), (a = !0));
          continue;
        }
        if (d === '"' || d === "'" || d === "`") {
          ((s = d), (r += d));
          continue;
        }
        if (d === "{") {
          (i++, (r += d));
          continue;
        }
        if (d === "}") {
          (i--, i > 0 && (r += d));
          continue;
        }
        r += d;
      }
      if (i !== 0)
        throw new L(`Unterminated '${e} { ... }' block`, {
          start: n,
          end: this.currentPosition(),
        });
      if (r.trim() === "")
        throw new L(`Empty '${e} { ... }' block`, {
          start: n,
          end: this.currentPosition(),
        });
      let c = r.slice(0, r.search(/\S/)),
        p = c.split(`
`),
        u = {
          offset: n.offset + 1 + c.length,
          line: n.line + p.length - 1,
          column:
            p.length === 1
              ? n.column + 1 + c.length
              : p[p.length - 1].length + 1,
        };
      this.tokens.push({
        type: e === "ts" ? "TS_CODE" : "AS_CODE",
        value: r.trim(),
        contentStart: u,
        span: { start: n, end: this.currentPosition() },
      });
    }
    readNumber() {
      let e = this.currentPosition(),
        n = "";
      if (
        ((n += this.readDigitsWithSeparators()),
        !this.isAtEnd() &&
          this.peek() === "." &&
          this.isDigit(this.peekAhead(1)))
      )
        ((n += this.advance()), (n += this.readDigitsWithSeparators()));
      else if (
        !this.isAtEnd() &&
        this.peek() === "." &&
        this.peekAhead(1) === "_"
      )
        throw new L(
          "Numeric separator must appear between two digits",
          this.currentSpan(2),
        );
      this.tokens.push({
        type: "NUMBER",
        value: n,
        span: { start: e, end: this.currentPosition() },
      });
    }
    readDigitsWithSeparators() {
      let e = "";
      for (; !this.isAtEnd() && this.isDigit(this.peek());) e += this.advance();
      for (; !this.isAtEnd() && this.peek() === "_";) {
        if (!this.isDigit(this.peekAhead(1)))
          throw new L(
            "Numeric separator must appear between two digits",
            this.currentSpan(1),
          );
        for (e += this.advance(); !this.isAtEnd() && this.isDigit(this.peek());)
          e += this.advance();
      }
      return e;
    }
    readIdentifierOrKeyword() {
      let e = this.currentPosition(),
        n = "";
      for (; !this.isAtEnd();) {
        let r = this.peekCodePoint();
        if (!this.isAlphaNumeric(r) && r !== "_") break;
        n += this.advanceCodePoint();
      }
      let i = { start: e, end: this.currentPosition() };
      if (_e[n]) {
        let r = this.tokens[this.tokens.length - 1],
          s = this.tokens.length - 1;
        for (; s >= 0 && this.tokens[s].type === "NEWLINE";) s--;
        if (n === "try" && this.tokens[s]?.type === "|>>") {
          this.tokens.push({ type: "IDENTIFIER", value: n, span: i });
          return;
        }
        if (r && r.type === ".") {
          this.tokens.push({ type: "IDENTIFIER", value: n, span: i });
          return;
        }
        if (n === "type" || n === "data") {
          if (
            (r && r.type === "import") ||
            (n === "type" &&
              r?.type === "export" &&
              /^[ \t]*\{/.test(this.source.slice(this.offset))) ||
            this.braceStack[this.braceStack.length - 1] === "record" ||
            this.braceStack[this.braceStack.length - 1] === "import"
          ) {
            this.tokens.push({ type: "IDENTIFIER", value: n, span: i });
            return;
          }
          if (r && (r.type === "{" || r.type === ",")) {
            for (
              let o = this.tokens.length - 1;
              o >= 0 && this.tokens[o].type !== "NEWLINE";
              o--
            )
              if (this.tokens[o].type === "import") {
                this.tokens.push({ type: "IDENTIFIER", value: n, span: i });
                return;
              }
          }
        }
        throw new L(_e[n], i);
      }
      if (n === "as" && /^[ \t]*\{/.test(this.source.slice(this.offset))) {
        (this.tokens.push({ type: "as", value: n, span: i }),
          this.readTsCode("as"));
        return;
      }
      if (Ee[n]) {
        if (
          (this.tokens.push({ type: Ee[n], value: n, span: i }), n === "ts")
        ) {
          let r = this.tokens.length - 2;
          for (
            ;
            r >= 0 &&
            (this.tokens[r].type === "NEWLINE" ||
              this.tokens[r].type === "INDENT");
          )
            r--;
          if ((r >= 0 ? this.tokens[r] : void 0)?.type === "from") return;
          let o = this.offset;
          for (
            ;
            o < this.source.length &&
            (this.source[o] === " " || this.source[o] === "	");
          )
            o++;
          if (
            this.source.slice(o, o + 6) === "schema" &&
            (o + 6 >= this.source.length ||
              !this.isAlphaNumeric(this.source[o + 6]))
          )
            return;
          this.readTsCode();
          return;
        }
        return;
      }
      if (n === "_") {
        this.tokens.push({ type: "_", value: "_", span: i });
        return;
      }
      this.isUpperIdentifierStart(n)
        ? this.tokens.push({ type: "UPPER_IDENTIFIER", value: n, span: i })
        : this.tokens.push({ type: "IDENTIFIER", value: n, span: i });
    }
    skipComment() {
      for (
        ;
        !this.isAtEnd() &&
        this.peek() !==
          `
` &&
        this.peek() !== "\r";
      )
        this.advance();
    }
    isAtEnd() {
      return this.offset >= this.source.length;
    }
    peek() {
      return this.source[this.offset] || "\0";
    }
    peekAhead(e) {
      return this.source[this.offset + e] || "\0";
    }
    matchAhead(e) {
      return this.source.slice(this.offset, this.offset + e.length) === e;
    }
    advance() {
      let e = this.source[this.offset++];
      return (this.column++, e);
    }
    emitToken(e, n, i) {
      let r = this.currentPosition();
      for (let s = 0; s < i; s++) this.advance();
      this.tokens.push({
        type: e,
        value: n,
        span: { start: r, end: this.currentPosition() },
      });
    }
    isDigit(e) {
      return e >= "0" && e <= "9";
    }
    peekCodePoint() {
      let e = this.source.codePointAt(this.offset);
      return e === void 0 ? "" : String.fromCodePoint(e);
    }
    peekAheadCodePoint(e) {
      let n = this.source.codePointAt(this.offset + e);
      return n === void 0 ? "" : String.fromCodePoint(n);
    }
    advanceCodePoint() {
      let e = this.peekCodePoint();
      for (let n = 0; n < e.length; n += 1) this.advance();
      return e;
    }
    isAlpha(e) {
      return ri.test(e);
    }
    isAlphaNumeric(e) {
      return si.test(e);
    }
    isUpperIdentifierStart(e) {
      return Ur.test(jr(e));
    }
    currentPosition() {
      return { line: this.line, column: this.column, offset: this.offset };
    }
    currentSpan(e) {
      return {
        start: this.currentPosition(),
        end: {
          line: this.line,
          column: this.column + e,
          offset: this.offset + e,
        },
      };
    }
    isInJsxChildrenOrTag() {
      if (this.jsxStack.length === 0) return !1;
      let e = this.jsxStack[this.jsxStack.length - 1];
      return (
        e.kind === "tag" || e.kind === "closing_tag" || e.kind === "children"
      );
    }
    skipQuotedLookahead(e) {
      let n = this.peekAhead(e),
        i = e + 1;
      for (; i < 4096;) {
        let r = this.peekAhead(i);
        if (
          r === "\0" ||
          r ===
            `
` ||
          r === "\r"
        )
          return null;
        if (r === "\\") {
          i += 2;
          continue;
        }
        if (r === n) return i + 1;
        i++;
      }
      return null;
    }
    isGenericFunctionStart() {
      if (this.peek() !== "<") return !1;
      let e = 1,
        n = 1;
      for (; n < 4096;) {
        let i = this.peekAhead(n);
        if (
          i === "\0" ||
          i ===
            `
` ||
          i === "\r"
        )
          return !1;
        if (i === '"' || i === "'" || i === "`") {
          let r = this.skipQuotedLookahead(n);
          if (r === null) return !1;
          n = r;
          continue;
        }
        if (i === "<") {
          (e++, n++);
          continue;
        }
        if (i === ">") {
          if (this.peekAhead(n - 1) === "=") {
            n++;
            continue;
          }
          if ((e--, e === 0)) {
            let r = n + 1;
            for (; this.peekAhead(r) === " ";) r++;
            if (this.peekAhead(r) !== "(") return !1;
            let s = 1,
              o = r + 1;
            for (; o < 4096;) {
              let a = this.peekAhead(o);
              if (
                a === "\0" ||
                a ===
                  `
` ||
                a === "\r"
              )
                return !1;
              if (a === '"' || a === "'" || a === "`") {
                let c = this.skipQuotedLookahead(o);
                if (c === null) return !1;
                o = c;
                continue;
              }
              if (a === "(") s++;
              else if (a === ")" && (s--, s === 0)) {
                let c = o + 1;
                for (; this.peekAhead(c) === " ";) c++;
                return (
                  this.peekAhead(c) === ":" ||
                  (this.peekAhead(c) === "=" && this.peekAhead(c + 1) === ">")
                );
              }
              o++;
            }
            return !1;
          }
        }
        n++;
      }
      return !1;
    }
    isInJsxChildren() {
      return (
        !this.braceStack.includes("interpolation") &&
        this.jsxStack.length > 0 &&
        this.jsxStack[this.jsxStack.length - 1].kind === "children"
      );
    }
    isJsxTagStart() {
      if (!this.isFunx || this.peek() !== "<" || this.isGenericFunctionStart())
        return !1;
      let e = this.peekAheadCodePoint(1);
      if (!this.isAlpha(e) && e !== "_" && e !== ">") return !1;
      let n =
        this.tokens.length > 0 ? this.tokens[this.tokens.length - 1] : null;
      return n
        ? !new Set([
            "IDENTIFIER",
            "UPPER_IDENTIFIER",
            "NUMBER",
            "STRING",
            "STRING_PART",
            "INTERPOLATION_END",
            "TEMPLATE_STRING",
            "TEMPLATE_PART",
            ")",
            "]",
            "}",
            "true",
            "false",
            "_",
          ]).has(n.type)
        : !0;
    }
    advanceWhitespaceNewline() {
      (this.peek() === "\r" && this.advance(),
        this.peek() ===
          `
` && this.advance(),
        this.line++,
        (this.column = 1),
        (this.atLineStart = !0));
    }
    readJsxChildren() {
      let e = this.peek();
      if (e === "<") {
        this.matchAhead("</")
          ? (this.emitToken("JSX_CLOSING_TAG_OPEN", "</", 2),
            this.jsxStack.push({ kind: "closing_tag", hasTagName: !1 }))
          : (this.emitToken("JSX_TAG_OPEN", "<", 1),
            this.jsxStack.push({ kind: "tag", hasTagName: !1 }));
        return;
      }
      if (e === "{") {
        (this.emitToken("{", "{", 1),
          this.braceStack.push("jsx_expr"),
          this.jsxStack.push({ kind: "expr" }));
        return;
      }
      let n = this.currentPosition(),
        i = "";
      for (; !this.isAtEnd() && this.peek() !== "<" && this.peek() !== "{";) {
        let r = this.advance();
        r === "\r"
          ? (this.peek() ===
              `
` && this.advance(),
            this.line++,
            (this.column = 1),
            (i += `
`))
          : r ===
              `
`
            ? (this.line++,
              (this.column = 1),
              (i += `
`))
            : (i += r);
      }
      i.length > 0 &&
        this.tokens.push({
          type: "JSX_TEXT",
          value: i,
          span: { start: n, end: this.currentPosition() },
        });
    }
    readJsxTag(e) {
      let n = this.peek();
      if (n === " " || n === "	") {
        this.advance();
        return;
      }
      if (
        n === "\r" ||
        n ===
          `
`
      ) {
        this.advanceWhitespaceNewline();
        return;
      }
      if (this.matchAhead("//")) {
        this.skipComment();
        return;
      }
      if (!e.hasTagName) {
        if (n === ">") {
          (this.emitToken("JSX_TAG_CLOSE", ">", 1),
            e.kind === "tag"
              ? (e.kind = "children")
              : (this.jsxStack.pop(),
                this.jsxStack.length > 0 &&
                  this.jsxStack[this.jsxStack.length - 1].kind === "children" &&
                  this.jsxStack.pop()));
          return;
        }
        let r = this.peekCodePoint();
        if (this.isAlpha(r) || r === "_") {
          let o = this.currentPosition(),
            a = "";
          for (; !this.isAtEnd();) {
            let p = this.peekCodePoint();
            if (!this.isAlphaNumeric(p) && p !== "_" && p !== "-") break;
            a += this.advanceCodePoint();
          }
          e.hasTagName = !0;
          let c = this.isUpperIdentifierStart(a)
            ? "UPPER_IDENTIFIER"
            : "IDENTIFIER";
          this.tokens.push({
            type: c,
            value: a,
            span: { start: o, end: this.currentPosition() },
          });
          return;
        }
        let s = e.kind === "closing_tag" ? "</" : "<";
        throw new L(
          `Expected tag name after '${s}', found '${n}'`,
          this.currentSpan(1),
        );
      }
      if (n === ".") {
        (this.emitToken(".", ".", 1), (e.hasTagName = !1));
        return;
      }
      if (this.matchAhead("/>")) {
        (this.emitToken("JSX_SLASH_CLOSE", "/>", 2), this.jsxStack.pop());
        return;
      }
      if (n === ">") {
        (this.emitToken("JSX_TAG_CLOSE", ">", 1),
          e.kind === "tag"
            ? (e.kind = "children")
            : (this.jsxStack.pop(),
              this.jsxStack.length > 0 &&
                this.jsxStack[this.jsxStack.length - 1].kind === "children" &&
                this.jsxStack.pop()));
        return;
      }
      if (n === "=") {
        this.emitToken("=", "=", 1);
        return;
      }
      if (n === '"') {
        this.scanStringSegment(!1);
        return;
      }
      if (n === "{") {
        (this.emitToken("{", "{", 1),
          this.braceStack.push("jsx_expr"),
          this.jsxStack.push({ kind: "expr" }));
        return;
      }
      let i = this.peekCodePoint();
      if (this.isAlpha(i) || i === "_" || i === "-") {
        let r = this.currentPosition(),
          s = "";
        for (; !this.isAtEnd();) {
          let o = this.peekCodePoint();
          if (!this.isAlphaNumeric(o) && o !== "_" && o !== "-" && o !== ":")
            break;
          s += this.advanceCodePoint();
        }
        this.tokens.push({
          type: "JSX_ATTRIBUTE_NAME",
          value: s,
          span: { start: r, end: this.currentPosition() },
        });
        return;
      }
      throw new L(
        `Unexpected character '${n}' in JSX tag`,
        this.currentSpan(1),
      );
    }
  };
var b = class extends N {
    diagnostics;
    constructor(e, n) {
      (super(e, n), (this.name = "ParseError"));
    }
  },
  Ue =
    "Function block must end with an explicit '=> returnValue'. Multi-statement functions require an explicit return arrow to distinguish returned values from side effects. Use '=> value' or rewrite as an inline single-expression lambda '(args) => expr'. See docs/syntax.md#311-explicit-returns-and-conditional-execution.",
  Qe =
    "Effect block must end with an explicit '=> returnValue'. Effect blocks require an explicit return arrow to ensure values are yielded and returned properly. Use '=> value' to return, or '_ <- effect' followed by '=> Void' to discard. See docs/syntax.md#93-the-non-final-expression-rule-and-control-flow-lowering.",
  Ot =
    "Non-final bare expression in effect block is not executed. Use '<-' to run an effect or '_ <-' to discard its value. See docs/syntax.md#93-the-non-final-expression-rule-and-control-flow-lowering.";
var Ye = class {
  constructor(e) {
    this.ctx = e;
  }
  ctx;
  parseLogicalOr() {
    let e = this.parseLogicalAnd();
    for (; this.ctx.matchContinuation("or");) {
      this.ctx.skipContinuationLayout();
      let n = this.parseLogicalAnd();
      e = {
        kind: "BinaryExpression",
        operator: "or",
        left: e,
        right: n,
        span: { start: e.span.start, end: n.span.end },
      };
    }
    return e;
  }
  parseLogicalAnd() {
    let e = this.parseEquality();
    for (; this.ctx.matchContinuation("and");) {
      this.ctx.skipContinuationLayout();
      let n = this.parseEquality();
      e = {
        kind: "BinaryExpression",
        operator: "and",
        left: e,
        right: n,
        span: { start: e.span.start, end: n.span.end },
      };
    }
    return e;
  }
  isPrimitiveLiteral(e) {
    return !!(
      e.kind === "NumberLiteral" ||
      e.kind === "StringLiteral" ||
      e.kind === "BooleanLiteral" ||
      (e.kind === "UnaryExpression" && this.isPrimitiveLiteral(e.argument)) ||
      e.kind === "BinaryExpression"
    );
  }
  parseEquality() {
    let e = this.parseComparison();
    for (; this.ctx.matchContinuation("#=", "#!", "@=", "@!");) {
      let n = this.ctx.previous(),
        i = n.value;
      this.ctx.skipContinuationLayout();
      let r = this.parseComparison();
      if (
        (i === "@=" || i === "@!") &&
        (this.isPrimitiveLiteral(e) || this.isPrimitiveLiteral(r))
      )
        throw new b(
          `Reference identity operator '${i}' cannot be used with primitive values; use '#=' or '#!' for value equality`,
          n.span,
        );
      e = {
        kind: "BinaryExpression",
        operator: i,
        left: e,
        right: r,
        span: { start: e.span.start, end: r.span.end },
      };
    }
    return e;
  }
  parseComparison() {
    let e = this.parseAdditive();
    for (; this.ctx.matchContinuation("<", "<=", ">", ">=");) {
      let n = this.ctx.previous().value;
      this.ctx.skipContinuationLayout();
      let i = this.parseAdditive();
      e = {
        kind: "BinaryExpression",
        operator: n,
        left: e,
        right: i,
        span: { start: e.span.start, end: i.span.end },
      };
    }
    return e;
  }
  parseAdditive() {
    let e = this.parseMultiplicative();
    for (; this.ctx.matchContinuation("+", "-");) {
      let n = this.ctx.previous().value;
      this.ctx.skipContinuationLayout();
      let i = this.parseMultiplicative();
      e = {
        kind: "BinaryExpression",
        operator: n,
        left: e,
        right: i,
        span: { start: e.span.start, end: i.span.end },
      };
    }
    return e;
  }
  parseMultiplicative() {
    let e = this.parseExponent();
    for (; this.ctx.matchContinuation("*", "/", "%");) {
      let n = this.ctx.previous().value;
      this.ctx.skipContinuationLayout();
      let i = this.parseExponent();
      e = {
        kind: "BinaryExpression",
        operator: n,
        left: e,
        right: i,
        span: { start: e.span.start, end: i.span.end },
      };
    }
    return e;
  }
  parseExponent() {
    let e = this.parseUnary();
    if (this.ctx.matchContinuation("**")) {
      this.ctx.skipContinuationLayout();
      let n = this.parseExponent();
      e = {
        kind: "BinaryExpression",
        operator: "**",
        left: e,
        right: n,
        span: { start: e.span.start, end: n.span.end },
      };
    }
    return e;
  }
  parseUnary() {
    if (this.ctx.match("not", "-")) {
      let e = this.ctx.previous().span.start,
        n = this.ctx.previous().value,
        i = this.parseUnary();
      return {
        kind: "UnaryExpression",
        operator: n,
        argument: i,
        span: { start: e, end: i.span.end },
      };
    }
    return this.ctx.parsePostfix();
  }
};
function ai(t, e) {
  let n = e.logical();
  for (; Jr(t);) {
    Wr(t);
    let i = t.previous().type === "|>>";
    t.skipContinuationLayout();
    let r = Vr(t, e);
    if (i && (r.kind === "MatchExpression" || r.kind === "MutBlockExpression"))
      throw new b("'|>>' requires a thunk-taking function", r.span);
    n = {
      kind: "PipelineExpression",
      left: n,
      right: r,
      deferred: i || void 0,
      span: { start: n.span.start, end: r.span.end },
    };
  }
  return n;
}
function Jr(t) {
  if (t.check("|>") || t.check("|>>")) return !0;
  if (t.check("NEWLINE")) {
    let e = 1;
    for (; t.peekAhead(e).type === "NEWLINE";) e++;
    if (t.peekAhead(e).type === "|>" || t.peekAhead(e).type === "|>>")
      return !0;
  }
  return !1;
}
function Wr(t) {
  if (
    !t.match("|>", "|>>") &&
    (t.skipContinuationLayout(), !t.match("|>", "|>>"))
  )
    throw new b("Expected '|>' or '|>>' in pipeline", t.peek().span);
}
function Vr(t, e) {
  return t.match("mut")
    ? e.mut()
    : t.match("match")
      ? e.match(!1)
      : t.match("catch")
        ? e.match(!0)
        : e.logical();
}
function oi(t) {
  if (t.match("export")) {
    let e = t.previous().span.start;
    if (t.match("default")) return Lt(t, e);
    if (Bt(t)) return Ft(t, e);
    let n = t.match("js"),
      i = !n && t.match("ts"),
      r = Ze(t, n, i);
    if (
      r.kind !== "SchemaDeclaration" &&
      r.kind !== "ErrorDeclaration" &&
      r.kind !== "ServiceDeclaration" &&
      r.kind !== "BindingDeclaration"
    )
      throw new b("Invalid declaration for export", r.span);
    return {
      kind: "ExportDeclaration",
      declaration: r,
      span: { start: e, end: r.span.end },
    };
  }
  return Ze(t);
}
function Bt(t) {
  let e = t.check("IDENTIFIER") && t.peek().value === "type" ? 1 : 0;
  if (t.peekAhead(e).type !== "{") return !1;
  for (
    ;
    t.peekAhead(e).type !== "}" &&
    t.peekAhead(e).type !== "NEWLINE" &&
    t.peekAhead(e).type !== "EOF";
  )
    e++;
  return t.peekAhead(e).type === "}" && t.peekAhead(e + 1).type === "from";
}
function Ft(t, e) {
  let n = t.check("IDENTIFIER") && t.peek().value === "type";
  (n && t.advance(), t.consume("{", "Expected '{' in re-export"));
  let i = [];
  if (!t.check("}"))
    do {
      let s = !1;
      !n &&
        t.check("IDENTIFIER") &&
        t.peek().value === "type" &&
        t.peekAhead(1).type !== "," &&
        t.peekAhead(1).type !== "}" &&
        t.peekAhead(1).value !== "as" &&
        (t.advance(), (s = !0));
      let o = t.parseAnyIdentifier(),
        a = o;
      (t.check("IDENTIFIER") &&
        t.peek().value === "as" &&
        (t.advance(), (a = t.parseAnyIdentifier())),
        i.push({
          kind: "ImportSpecifier",
          imported: o,
          local: a,
          isTypeOnly: s,
          span: { start: o.span.start, end: a.span.end },
        }));
    } while (t.match(",") && !t.check("}"));
  (t.consume("}", "Expected '}' after re-export specifiers"),
    t.consume("from", "Expected 'from' after re-export specifiers"));
  let r = Re(t);
  return (
    t.consumeNewlineOrEof("Expected newline after re-export"),
    {
      kind: "ExportFromDeclaration",
      isTypeOnly: n,
      specifiers: i,
      source: r,
      span: { start: e, end: r.span.end },
    }
  );
}
function Lt(t, e) {
  if (t.hasDefaultExport)
    throw new b("Multiple default exports are not allowed", {
      start: e,
      end: t.previous().span.end,
    });
  t.hasDefaultExport = !0;
  let n = !1;
  t.match("NEWLINE") && (n = t.match("INDENT"));
  let i = t.parseExpression();
  return (
    n &&
      (t.skipNewlines(),
      !t.isAtEnd() &&
        !t.check("EOF") &&
        t.consume("DEDENT", "Expected unindent after default export")),
    t.consumeNewlineOrEof("Expected newline after default export"),
    {
      kind: "ExportDefaultDeclaration",
      expression: i,
      span: { start: e, end: i.span.end },
    }
  );
}
function Ze(t, e = !1, n = !1) {
  if (t.check("import")) return Mt(t);
  if (n) {
    if (t.check("schema")) return je(t, !0);
    throw new b("Expected 'schema' after 'export ts'", t.peek().span);
  }
  if (t.match("as")) {
    let i = t.previous().span.start,
      r = t.consume("AS_CODE", "Expected '{ ... }' after 'as'");
    return (
      t.consumeNewlineOrEof("Expected newline after as declaration"),
      {
        kind: "AsDeclaration",
        code: r.value,
        codeStart: r.contentStart,
        span: { start: i, end: r.span.end },
      }
    );
  }
  if (t.match("ts")) {
    let i = t.previous().span.start;
    if (t.check("schema")) return je(t, !0, i);
    let r = t.consumeTsCode();
    return (
      t.consumeNewlineOrEof("Expected newline after ts declaration"),
      {
        kind: "TsEscapeDeclaration",
        code: r.value,
        span: { start: i, end: r.span.end },
      }
    );
  }
  return t.match("js")
    ? et(t, !0)
    : t.check("schema")
      ? je(t)
      : t.check("error")
        ? Gt(t)
        : t.check("service")
          ? Xt(t)
          : t.check("when")
            ? t.parseWhenStatement()
            : et(t, e);
}
function Mt(t) {
  let e = t.consume("import", "Expected 'import'").span.start;
  if (t.check("STRING")) {
    let a = Re(t);
    return (
      t.consumeNewlineOrEof("Expected newline after import declaration"),
      {
        kind: "ImportDeclaration",
        isTypeOnly: !1,
        isSideEffect: !0,
        specifiers: [],
        source: a,
        span: { start: e, end: a.span.end },
      }
    );
  }
  let n =
    t.check("IDENTIFIER") &&
    t.peek().value === "type" &&
    t.peekAhead(1).type !== "from";
  n && t.advance();
  let i,
    r,
    s = [];
  if (
    (t.check("IDENTIFIER") || t.check("UPPER_IDENTIFIER")) &&
    ((i = t.parseAnyIdentifier()), !t.match(","))
  ) {
    t.consume("from", "Expected 'from' after import binding");
    let a = Re(t);
    return (
      t.consumeNewlineOrEof("Expected newline after import declaration"),
      {
        kind: "ImportDeclaration",
        isTypeOnly: n,
        isSideEffect: !1,
        defaultBinding: i,
        specifiers: s,
        source: a,
        span: { start: e, end: a.span.end },
      }
    );
  }
  if (t.match("*")) {
    if (!(t.check("IDENTIFIER") && t.peek().value === "as"))
      throw new b("Expected 'as' after '*' in namespace import", t.peek().span);
    (t.advance(), (r = t.parseAnyIdentifier()));
  } else {
    t.consume("{", "Expected '{' or '*' in import declaration");
    let a = () => {
      for (; t.match("NEWLINE") || t.match("INDENT") || t.match("DEDENT"););
    };
    if ((a(), !t.check("}")))
      do {
        let c = !1;
        if (
          t.check("IDENTIFIER") &&
          t.peek().value === "type" &&
          t.peekAhead(1).type !== "," &&
          t.peekAhead(1).type !== "}" &&
          t.peekAhead(1).value !== "as" &&
          (t.advance(), (c = !0), n)
        )
          throw new b(
            "A type-only import cannot contain a type-only specifier",
            t.previous().span,
          );
        let p;
        if (t.match("default")) {
          let l = t.previous();
          p = { kind: "Identifier", name: l.value, span: l.span };
        } else p = t.parseAnyIdentifier();
        let u = p;
        if (t.check("IDENTIFIER") && t.peek().value === "as")
          (t.advance(), (u = t.parseAnyIdentifier()));
        else if (p.name === "default")
          throw new b("A default import specifier requires an alias", p.span);
        s.push({
          kind: "ImportSpecifier",
          isTypeOnly: c,
          imported: p,
          local: u,
          span: { start: p.span.start, end: u.span.end },
        });
        let d = 0;
        for (
          ;
          t.peekAhead(d).type === "NEWLINE" ||
          t.peekAhead(d).type === "INDENT" ||
          t.peekAhead(d).type === "DEDENT";
        )
          d++;
        if (
          ((t.peekAhead(d).type === "," || t.peekAhead(d).type === "}") && a(),
          !t.match(","))
        )
          break;
        a();
      } while (!t.check("}"));
    t.consume("}", "Expected '}' after import specifiers");
  }
  t.consume("from", "Expected 'from' after import specifiers");
  let o = Re(t);
  return (
    t.consumeNewlineOrEof("Expected newline after import declaration"),
    {
      kind: "ImportDeclaration",
      isTypeOnly: n,
      isSideEffect: !1,
      defaultBinding: i,
      namespaceBinding: r,
      specifiers: s,
      source: o,
      span: { start: e, end: o.span.end },
    }
  );
}
function Re(t) {
  if (!t.check("STRING"))
    throw new b(
      "Expected a non-interpolated string module specifier",
      t.peek().span,
    );
  return t.parseStringLiteral();
}
function _t(t, e, n = {}) {
  let i = e === "schema" ? "schema" : e === "error" ? "error" : "service",
    r = t.consume(e, `Expected '${i}'`),
    s = n.start ?? r.span.start,
    o = t.parseUpperIdentifier(),
    a;
  t.check("<") && (a = t.parseTypeParameters());
  let c;
  n.customTag && t.check("STRING") && (c = t.parseStringLiteral());
  let p = !1;
  return (
    n.requireEquals
      ? (t.consume("=", `Expected '=' after ${i} name`), (p = !0))
      : (p = t.match("=")),
    { start: s, id: o, typeParams: a, customTag: c, hasEquals: p }
  );
}
function je(t, e = !1, n) {
  let i = _t(t, "schema", { start: n, requireEquals: !0 }),
    r = e ? Ut(t) : jt(t);
  return (
    t.consumeNewlineOrEof("Expected newline after schema declaration"),
    {
      kind: "SchemaDeclaration",
      id: i.id,
      typeParams: i.typeParams,
      body: r,
      isTs: e ? !0 : void 0,
      span: { start: i.start, end: r.span.end },
    }
  );
}
function Ut(t) {
  t.skipNewlines();
  let e = t.parseTypeNode();
  return { kind: "TsDerivedSchema", targetType: e, span: e.span };
}
function jt(t) {
  if ((t.skipNewlines(), t.check("from"))) return xt(t);
  if (t.check("|") || (t.check("INDENT") && t.peekAhead(1).type === "|")) {
    let n = t.check("INDENT") ? t.peekAhead(2) : t.peekAhead(1);
    return ["STRING", "NUMBER", "true", "false", "{"].includes(n.type)
      ? Wt(t)
      : Vt(t);
  }
  if (t.check("{")) return Jt(t);
  let e = t.parseTypeNode();
  if (t.match("|>")) {
    let n = t.parseExpression();
    return {
      kind: "RefinementSchema",
      baseType: e,
      refinement: n,
      span: { start: e.span.start, end: n.span.end },
    };
  }
  return { kind: "TypeSignatureSchema", signature: e, span: e.span };
}
function xt(t) {
  let e = t.consume("from", "Expected 'from'");
  if (
    (t.consume("ts", "Expected 'ts' after 'from'"),
    t.consume("<", "Expected '<' after 'ts'"),
    t.check(">"))
  )
    throw new b("Expected type argument inside 'ts<...>'", t.peek().span);
  let n = [];
  do n.push(t.parseTypeNode());
  while (t.match(",") && !t.check(">"));
  let i = t.consume(">", "Expected '>' after type argument");
  return {
    kind: "ImportedTsSchema",
    typeNode: n[0],
    typeArgs: n,
    typeArguments: n,
    span: { start: e.span.start, end: i.span.end },
  };
}
function Jt(t) {
  let e = t.consume("{", "Expected '{'").span.start,
    n = [];
  t.skipNewlines();
  let i = t.match("INDENT");
  for (
    ;
    !t.check("}") &&
    !t.check("DEDENT") &&
    !t.isAtEnd() &&
    (t.skipNewlines(), !(t.check("}") || t.check("DEDENT")));
  ) {
    let s = t.parseRecordKeyIdentifier();
    if (t.match("?"))
      throw new b(
        "Optional '?' schema field syntax is disabled in FunkScript; use 'Option<T>' or a default value '= default'",
        t.previous().span,
      );
    t.consume(":", "Expected ':' after field name");
    let o = t.allowDefaultedRecordFields;
    t.allowDefaultedRecordFields = !0;
    let a, c;
    try {
      ((a = t.parseTypeNode()), t.match("|>") && (c = t.parseExpression()));
    } finally {
      t.allowDefaultedRecordFields = o;
    }
    let p;
    (t.match("=") && (p = t.parseExpression()),
      n.push({
        kind: "RecordFieldSchema",
        name: s,
        typeAnnotation: a,
        refinement: c,
        defaultValue: p,
        span: { start: s.span.start, end: (p || c || a).span.end },
      }),
      t.match(","),
      t.skipNewlines());
  }
  (i && t.consume("DEDENT", "Expected unindent after schema fields"),
    t.skipNewlines());
  let r = t.consume("}", "Expected '}' after record schema").span.end;
  return { kind: "RecordSchema", fields: n, span: { start: e, end: r } };
}
function Wt(t) {
  let e = t.peek().span.start,
    n = t.match("INDENT"),
    i = [];
  for (; t.match("|");) {
    let r = t.allowDefaultedRecordFields;
    t.allowDefaultedRecordFields = !0;
    try {
      i.push(t.parsePrimaryType());
    } finally {
      t.allowDefaultedRecordFields = r;
    }
    t.skipNewlines();
  }
  return (
    n && t.consume("DEDENT", "Expected unindent after union members"),
    {
      kind: "StructuralUnionSchema",
      members: i,
      span: { start: e, end: i[i.length - 1].span.end },
    }
  );
}
function Vt(t) {
  let e = t.peek().span.start,
    n = [],
    i = t.match("INDENT");
  for (; t.match("|") || (n.length === 0 && t.check("UPPER_IDENTIFIER"));) {
    let r = t.previous().span.start,
      s = t.parseUpperIdentifier(),
      o = [];
    if (t.match("(")) {
      if (!t.check(")"))
        do {
          let a = t.parseIdentifier();
          if (t.match("?"))
            throw new b(
              "Optional '?' variant field syntax is disabled in FunkScript; use 'Option<T>'",
              t.previous().span,
            );
          t.consume(":", "Expected ':' after variant field name");
          let c = t.parseTypeNode();
          o.push({
            kind: "VariantField",
            name: a,
            typeAnnotation: c,
            span: { start: a.span.start, end: c.span.end },
          });
        } while (t.match(",") && !t.check(")"));
      t.consume(")", "Expected ')' after variant fields");
    }
    if (
      (n.push({
        kind: "VariantDeclaration",
        name: s,
        fields: o,
        span: { start: r, end: t.previous().span.end },
      }),
      t.skipNewlines(),
      !t.check("|"))
    )
      break;
  }
  return (
    i && t.consume("DEDENT", "Expected unindent after tagged union variants"),
    {
      kind: "TaggedUnionSchema",
      variants: n,
      span: { start: e, end: n[n.length - 1].span.end },
    }
  );
}
function Gr(t) {
  let e = t.parseIdentifier();
  if (t.match("?"))
    throw new b(
      "Optional '?' error field syntax is disabled in FunkScript; use 'Option<T>'",
      t.previous().span,
    );
  t.consume(":", "Expected ':' after error field name");
  let n = t.parseTypeNode();
  return {
    kind: "ErrorField",
    name: e,
    typeAnnotation: n,
    span: { start: e.span.start, end: n.span.end },
  };
}
function pi(t, e, n) {
  let i = [];
  for (
    t.skipNewlines(), t.match("INDENT");
    !t.check("}") && !t.check("DEDENT") && !t.isAtEnd();
  ) {
    if (
      (i.push(e(t)),
      !t.match(",") &&
        !t.check("NEWLINE") &&
        !t.check("}") &&
        !t.check("DEDENT") &&
        !t.isAtEnd() &&
        t.previous().span.end.line === t.peek().span.start.line)
    )
      throw new b(`Expected ',' or newline between ${n} fields`, t.peek().span);
    t.skipNewlines();
  }
  t.match("DEDENT");
  let r = t.consume("}", `Expected '}' after ${n} fields`);
  if (
    !t.isAtEnd() &&
    !t.check("NEWLINE") &&
    r.span.end.line === t.peek().span.start.line
  )
    throw new b(`Expected newline after ${n} declaration`, t.peek().span);
  return i;
}
function Gt(t) {
  let e = _t(t, "error");
  if (!e.hasEquals)
    throw new b(
      t.check("(")
        ? "'error' declarations use a braced body. Write 'error Name = { field: Type }'."
        : "Expected '=' after error name",
      t.peek().span,
    );
  if ((t.skipNewlines(), !t.check("{")))
    throw new b("Expected '{' after '=' in error declaration", t.peek().span);
  t.consume("{", "Expected '{' after '='");
  let n = pi(t, Gr, "error");
  return {
    kind: "ErrorDeclaration",
    id: e.id,
    typeParams: e.typeParams,
    fields: n,
    span: { start: e.start, end: t.previous().span.end },
  };
}
function Xr(t) {
  let e = t.peek().span.start,
    n = t.parseIdentifier();
  t.consume(":", "Expected ':' after service member name");
  let i = t.parseFunctionTypeNode();
  if (i.kind !== "FunctionTypeNode")
    throw new b("Expected function type signature for service member", i.span);
  return {
    kind: "ServiceMember",
    name: n,
    typeAnnotation: i,
    span: { start: e, end: i.span.end },
  };
}
function Xt(t) {
  let e = _t(t, "service", { customTag: !0 });
  if (!e.hasEquals)
    throw new b(
      "'service' declarations use a braced body. Write 'service Name = { method: (...) => Effect<...> }'.",
      t.peek().span,
    );
  if ((t.skipNewlines(), !t.check("{")))
    throw new b("Expected '{' after '=' in service declaration", t.peek().span);
  t.consume("{", "Expected '{' after '='");
  let n = pi(t, Xr, "service");
  return {
    kind: "ServiceDeclaration",
    id: e.id,
    typeParams: e.typeParams,
    customTag: e.customTag,
    members: n,
    span: { start: e.start, end: t.previous().span.end },
  };
}
function et(t, e = !1) {
  let n = t.peek().span.start,
    i = t.match("mut"),
    r;
  if (t.check("{") || t.check("[")) {
    if (((r = t.parseBindingPattern()), i))
      for (let p of t.collectPatternVariables(r)) t.addMutableVariable(p);
  } else ((r = t.parseAnyIdentifier()), i && t.addMutableVariable(r.name));
  let s;
  (r.kind === "Identifier" || r.kind === "UpperIdentifier") &&
    t.check("<") &&
    (s = t.parseTypeParameters());
  let o;
  (t.match(":") && (o = t.parseTypeNode()),
    t.consume("=", "Expected '=' in binding declaration"));
  let a = !1;
  t.match("NEWLINE") && (a = t.match("INDENT"));
  let c = t.parseExpression();
  if (s) {
    if (c.kind !== "FunctionExpression")
      throw new b(
        "Generic type parameters require a function initializer",
        s[0].span,
      );
    if (c.typeParams?.length)
      throw new b(
        "Generic type parameters may be declared either after the binding name or before the parameter list, not both",
        s[0].span,
      );
    ((c.typeParams = s),
      (c.span = { start: s[0].span.start, end: c.span.end }));
  }
  return (
    a &&
      (t.skipNewlines(),
      !t.isAtEnd() &&
        !t.check("EOF") &&
        t.consume("DEDENT", "Expected unindent after binding expression")),
    t.consumeNewlineOrEof("Expected newline after binding"),
    {
      kind: "BindingDeclaration",
      isMut: i,
      isJs: e,
      id: r,
      typeAnnotation: o,
      init: c,
      span: { start: n, end: c.span.end },
    }
  );
}
function Ht(t) {
  let e = t.consume("JSX_TAG_OPEN", "Expected '<'").span.start,
    n = ci(t),
    i = [];
  for (
    ;
    !t.check("JSX_TAG_CLOSE") &&
    !t.check("JSX_SLASH_CLOSE") &&
    !t.isAtEnd() &&
    (t.skipNewlines(),
    !(t.check("JSX_TAG_CLOSE") || t.check("JSX_SLASH_CLOSE")));
  )
    (i.push(Hr(t)), t.skipNewlines());
  if (t.match("JSX_SLASH_CLOSE")) {
    let d = t.previous();
    return {
      kind: "JSXSelfClosingElement",
      name: n,
      attributes: i,
      span: { start: e, end: d.span.end },
    };
  }
  let r = t.consume(
      "JSX_TAG_CLOSE",
      "Expected '>' or '/>' after JSX attributes",
    ),
    s = {
      kind: "JSXOpeningElement",
      name: n,
      attributes: i,
      span: { start: e, end: r.span.end },
    },
    o = [];
  for (; !t.check("JSX_CLOSING_TAG_OPEN") && !t.isAtEnd();)
    if (t.check("JSX_TAG_OPEN")) o.push(Ht(t));
    else if (t.check("{")) o.push(di(t));
    else if (t.check("JSX_TEXT")) {
      let d = t.advance(),
        l = d.value;
      if (/^\s*[\r\n]\s*$/.test(l)) continue;
      let m = l.replace(/^\s*[\r\n]+\s*/, "").replace(/\s*[\r\n]+\s*$/, "");
      o.push({ kind: "JSXText", value: m, raw: l, span: d.span });
    } else
      throw new b(
        `Unexpected token '${t.peek().value}' in JSX children`,
        t.peek().span,
      );
  let a = t.consume(
      "JSX_CLOSING_TAG_OPEN",
      `Expected closing tag for <${oe(n)}>`,
    ).span.start,
    c = ci(t),
    p = t.consume("JSX_TAG_CLOSE", "Expected '>' to close tag");
  if (!qr(n, c))
    throw new b(`Expected closing tag </${oe(n)}>, found </${oe(c)}>`, c.span);
  let u = {
    kind: "JSXClosingElement",
    name: c,
    span: { start: a, end: p.span.end },
  };
  return {
    kind: "JSXElement",
    openingElement: s,
    children: o,
    closingElement: u,
    span: { start: s.span.start, end: u.span.end },
  };
}
function ci(t) {
  if (t.check("JSX_TAG_CLOSE")) {
    let n = t.peek().span.start;
    return { kind: "Identifier", name: "", span: { start: n, end: n } };
  }
  if (!t.check("IDENTIFIER") && !t.check("UPPER_IDENTIFIER"))
    throw new b(
      `Expected JSX tag name, found '${t.peek().value}'`,
      t.peek().span,
    );
  let e = t.parseAnyIdentifier();
  for (; t.match(".");) {
    let n = t.parsePropertyIdentifier();
    e = {
      kind: "MemberExpression",
      object: e,
      property: n,
      span: { start: e.span.start, end: n.span.end },
    };
  }
  return e;
}
function Hr(t) {
  if (t.match("{")) {
    let i = t.previous().span.start;
    t.consume("...", "Expected '...' in JSX spread attribute");
    let r = t.parseExpression(),
      s = t.consume("}", "Expected '}' after JSX spread").span.end;
    return {
      kind: "JSXSpreadAttribute",
      argument: r,
      span: { start: i, end: s },
    };
  }
  let e;
  if (t.check("JSX_ATTRIBUTE_NAME")) e = t.advance();
  else if (t.check("IDENTIFIER") || t.check("UPPER_IDENTIFIER"))
    e = t.advance();
  else
    throw new b(
      `Expected attribute name, found '${t.peek().value}'`,
      t.peek().span,
    );
  let n =
    e.type === "UPPER_IDENTIFIER"
      ? { kind: "UpperIdentifier", name: e.value, span: e.span }
      : { kind: "Identifier", name: e.value, span: e.span };
  if (t.match("=")) {
    let i;
    if (t.check("STRING") || t.check("STRING_PART")) i = t.parseStringLiteral();
    else if (t.check("{")) i = di(t);
    else
      throw new b(
        `Expected attribute value (string or expression container), found '${t.peek().value}'`,
        t.peek().span,
      );
    return {
      kind: "JSXAttribute",
      name: n,
      value: i,
      span: { start: n.span.start, end: i.span.end },
    };
  }
  return { kind: "JSXAttribute", name: n, span: n.span };
}
function di(t) {
  let e = t.consume("{", "Expected '{'").span.start;
  t.skipNewlines();
  let n = t.match("INDENT");
  t.skipNewlines();
  let i = t.parseExpression();
  (t.skipNewlines(), n && (t.match("DEDENT"), t.skipNewlines()));
  let r = t.consume("}", "Expected '}' after JSX expression").span.end;
  return {
    kind: "JSXExpressionContainer",
    expression: i,
    span: { start: e, end: r },
  };
}
function oe(t) {
  switch (t.kind) {
    case "Identifier":
    case "UpperIdentifier":
      return t.name;
    case "MemberExpression":
      return `${oe(t.object)}.${t.property.name}`;
    default:
      return "";
  }
}
function qr(t, e) {
  return oe(t) === oe(e);
}
function ui(t) {
  let e = qt(t);
  for (;;)
    if (t.check("TEMPLATE_STRING") || t.check("TEMPLATE_PART")) {
      let n = t.parseTemplateLiteral();
      e = {
        kind: "TaggedTemplateExpression",
        tag: e,
        template: n,
        span: { start: e.span.start, end: n.span.end },
      };
    } else if (t.check("<") && t.isTypeArgumentListBeforeTemplate()) {
      let n = t.parseTypeArguments(),
        i = t.parseTemplateLiteral();
      e = {
        kind: "TaggedTemplateExpression",
        tag: e,
        typeArguments: n,
        template: i,
        span: { start: e.span.start, end: i.span.end },
      };
    } else if (t.match("(")) {
      t.skipLayoutTokens();
      let n = [];
      if (!t.check(")"))
        do {
          if ((t.skipLayoutTokens(), t.check(")"))) break;
          if (t.match("...")) {
            let r = t.previous().span,
              s = t.parseExpression();
            n.push({
              kind: "SpreadElement",
              argument: s,
              span: { start: r.start, end: s.span.end },
            });
          } else n.push(t.parseExpression());
          t.skipLayoutTokens();
        } while (t.match(",") && !t.check(")"));
      t.skipLayoutTokens();
      let i = t.consume(")", "Expected ')' after call arguments").span.end;
      e = {
        kind: "CallExpression",
        callee: e,
        args: n,
        span: { start: e.span.start, end: i },
      };
    } else if (t.matchContinuation(".")) {
      t.skipContinuationLayout();
      let n = t.parsePropertyIdentifier();
      e = {
        kind: "MemberExpression",
        object: e,
        property: n,
        span: { start: e.span.start, end: n.span.end },
      };
    } else if (
      (e.kind === "Identifier" ||
        e.kind === "UpperIdentifier" ||
        e.kind === "MemberExpression") &&
      t.check("{") &&
      t.peek().span.start.line === e.span.end.line
    )
      e = Kr(t, e);
    else if (t.check("[") && t.peek().span.start.line === e.span.end.line) {
      t.advance();
      let n = t.parseExpression(),
        i = t.consume("]", "Expected ']' after index").span.end;
      e = {
        kind: "IndexExpression",
        object: e,
        index: n,
        span: { start: e.span.start, end: i },
      };
    } else break;
  return e;
}
function qt(t) {
  if (t.parsingBraceEffect && t.isAtEnd())
    throw new b("Expected '}' to close effect block", t.peek().span);
  if (t.check("<") && t.isGenericCallableStart())
    return t.parseGenericFunctionExpression();
  if (t.check("JSX_TAG_OPEN")) return t.parseJsxElement();
  if (t.match("_")) return { kind: "Placeholder", span: t.previous().span };
  if (t.match("???")) {
    let e = t.previous().span.start,
      n;
    return (
      t.check("STRING") &&
        (n = t
          .parseStringLiteral()
          .parts.map((i) => (i.kind === "StringRawPart" ? i.value : ""))
          .join("")),
      {
        kind: "TypedHole",
        label: n,
        span: { start: e, end: t.previous().span.end },
      }
    );
  }
  if (t.match("NUMBER")) {
    let e = t.previous();
    return {
      kind: "NumberLiteral",
      value: parseFloat(e.value.replaceAll("_", "")),
      raw: e.value,
      span: e.span,
    };
  }
  if (
    t.check("STRING") ||
    t.check("STRING_PART") ||
    t.check("INTERPOLATION_START")
  )
    return t.parseStringLiteral();
  if (t.check("TEMPLATE_STRING") || t.check("TEMPLATE_PART"))
    return t.parseTemplateLiteral();
  if (t.match("true"))
    return { kind: "BooleanLiteral", value: !0, span: t.previous().span };
  if (t.match("false"))
    return { kind: "BooleanLiteral", value: !1, span: t.previous().span };
  if (t.match("UPPER_IDENTIFIER"))
    return {
      kind: "UpperIdentifier",
      name: t.previous().value,
      span: t.previous().span,
    };
  if (t.match("IDENTIFIER"))
    return {
      kind: "Identifier",
      name: t.previous().value,
      span: t.previous().span,
    };
  if (t.match("(")) return zr(t);
  if (t.match("=>")) {
    let e = t.previous().span.start,
      n = t.parseFunctionBody(!0);
    return {
      kind: "FunctionExpression",
      params: [],
      body: n,
      span: { start: e, end: n.span.end },
    };
  }
  if (t.check("{")) return tt(t);
  if (t.check("[")) return Qr(t);
  if (t.match("match")) return t.parseMatchExpression();
  if (t.match("catch")) return t.parseMatchExpression(!1, !0);
  if (t.match("effect")) return t.parseEffectBlock();
  if (t.match("par")) return t.parseParBlock();
  if (t.match("js")) {
    let e = t.previous().span.start;
    if (
      t.isAtEnd() ||
      t.check("NEWLINE") ||
      t.check("EOF") ||
      t.check("DEDENT") ||
      t.check(")")
    )
      return { kind: "Identifier", name: "js", span: t.previous().span };
    if (t.match("."))
      throw new b(
        "FunkScript has no 'js.try'; use 'js <expr>' (or '<- js <expr>') directly.",
        t.previous().span,
      );
    let n = t.parseExpression();
    return {
      kind: "JsExpression",
      expression: n,
      span: { start: e, end: n.span.end },
    };
  }
  if (t.match("ts")) {
    let e = t.previous().span.start,
      n = t.consumeTsCode();
    return {
      kind: "TsEscapeExpression",
      code: n.value,
      span: { start: e, end: n.span.end },
    };
  }
  throw new b(
    `Unexpected token '${t.peek().value}' (${t.peek().type})`,
    t.peek().span,
  );
}
function zr(t) {
  let e = t.previous().span.start;
  return t.withNewlineContinuation(() => {
    if ((t.skipContinuationLayout(), t.match(")"))) {
      let { returnType: a, arrowConsumed: c } =
        t.parseOptionalReturnTypeWithArrow();
      if (c || t.match("=>")) {
        let p = t.parseFunctionBody(!0);
        return {
          kind: "FunctionExpression",
          params: [],
          returnType: a,
          body: p,
          span: { start: e, end: p.span.end },
        };
      }
      throw new b(
        "Empty parentheses '()' must be followed by '=>'",
        t.previous().span,
      );
    }
    let n = !1,
      i;
    t.match("...") && ((n = !0), (i = t.previous().span));
    let r = n ? t.parseIdentifier() : t.parseExpression();
    if (
      (t.skipContinuationLayout(),
      n || t.check(":") || t.check(",") || t.check("?") || t.check("="))
    ) {
      let a = t.expressionToBindingTarget(r);
      if (!a) throw new b("Expected a parameter name or pattern", r.span);
      let c = t.parseValueParameter(a, !0, n);
      i && (c.span = { start: i.start, end: c.span.end });
      let p = [c];
      for (; t.matchContinuation(",") && !t.check(")");) {
        t.skipContinuationLayout();
        let m = !1,
          f;
        t.match("...") && ((m = !0), (f = t.previous().span));
        let h;
        t.check("{") || t.check("[")
          ? (h = t.parseBindingPattern())
          : (h = t.parseIdentifier());
        let g = t.parseValueParameter(h, !0, m);
        (f && (g.span = { start: f.start, end: g.span.end }), p.push(g));
      }
      (t.skipContinuationLayout(),
        t.consume(")", "Expected ')' after parameters"),
        t.validateValueParameters(p));
      let { returnType: u, arrowConsumed: d } =
        t.parseOptionalReturnTypeWithArrow();
      if (!d && !t.match("=>"))
        throw new b("Expected '=>' after parameters", t.peek().span);
      let l = t.parseFunctionBody(!0);
      return {
        kind: "FunctionExpression",
        params: p,
        returnType: u,
        body: l,
        span: { start: e, end: l.span.end },
      };
    }
    (t.skipContinuationLayout(),
      t.consume(")", "Expected ')' after expression"));
    let { returnType: s, arrowConsumed: o } =
      t.parseOptionalReturnTypeWithArrow();
    if (o || t.match("=>")) {
      let a = t.parseFunctionBody(!0),
        c = t.expressionToBindingTarget(r);
      if (!c) throw new b("Expected parameter name or pattern", r.span);
      return {
        kind: "FunctionExpression",
        params: [{ kind: "Parameter", name: c, span: r.span }],
        returnType: s,
        body: a,
        span: { start: e, end: a.span.end },
      };
    }
    return r;
  });
}
function Kr(t, e) {
  let n = t.current;
  (t.advance(), t.skipNewlines());
  let i = t.match("INDENT");
  if (
    t.check("effect") &&
    (t.peekAhead(1).type === "{" || t.peekAhead(1).type === "(")
  ) {
    t.advance();
    let s = t.parseEffectBlock();
    ((s.unscoped = !0),
      t.skipNewlines(),
      i && t.consume("DEDENT", "Expected unindent after service layer effect"),
      t.skipNewlines());
    let o = t.consume("}", "Expected '}' after service layer effect").span.end;
    return {
      kind: "ServiceLayerExpression",
      service: e,
      implementation: s,
      span: { start: e.span.start, end: o },
    };
  }
  t.current = n;
  let r = tt(t);
  return {
    kind: "ServiceLayerExpression",
    service: e,
    implementation: r,
    span: { start: e.span.start, end: r.span.end },
  };
}
function tt(t) {
  let e = t.consume("{", "Expected '{'").span.start,
    n = [];
  t.skipNewlines();
  let i = t.match("INDENT");
  for (
    ;
    !t.check("}") &&
    !t.check("DEDENT") &&
    !t.isAtEnd() &&
    (t.skipNewlines(), !(t.check("}") || t.check("DEDENT")));
  ) {
    if (t.match("...")) {
      let s = t.previous().span.start,
        o = t.parseExpression();
      n.push({
        kind: "SpreadEntry",
        argument: o,
        span: { start: s, end: o.span.end },
      });
    } else {
      let s = t.parseRecordKeyIdentifier();
      if (t.match(".")) {
        let o = [s];
        do o.push(t.parsePropertyIdentifier());
        while (t.match("."));
        t.consume(":", "Expected ':' after dot-path");
        let a = t.parseExpression();
        n.push({
          kind: "DotPathEntry",
          path: o,
          value: a,
          span: { start: s.span.start, end: a.span.end },
        });
      } else if (t.match(":")) {
        let o = t.parseExpression();
        n.push({
          kind: "FieldEntry",
          key: s,
          value: o,
          span: { start: s.span.start, end: o.span.end },
        });
      } else n.push({ kind: "ShorthandEntry", key: s, span: s.span });
    }
    (t.match(","), t.skipNewlines());
  }
  (i && t.consume("DEDENT", "Expected unindent in record literal"),
    t.skipNewlines());
  let r = t.consume("}", "Expected '}'").span.end;
  return { kind: "RecordExpression", entries: n, span: { start: e, end: r } };
}
function Qr(t) {
  let e = t.consume("[", "Expected '['").span.start,
    n = [];
  for (t.skipNewlines(); !t.isAtEnd() && !t.check("]");) {
    if (n.length > 0) {
      let r = t.current;
      t.skipNewlines();
      let s = t.current > r;
      if (t.check("]")) break;
      if (t.match(",")) {
        if ((t.skipNewlines(), t.check("]"))) break;
      } else if (!s)
        throw new b(
          "Expected ',' or a newline between array elements",
          t.peek().span,
        );
    }
    if (t.match("...")) {
      let r = t.previous().span,
        s = t.parseExpression();
      n.push({
        kind: "SpreadElement",
        argument: s,
        span: { start: r.start, end: s.span.end },
      });
    } else n.push(t.parseExpression());
  }
  let i = t.consume("]", "Expected ']'").span.end;
  return { kind: "ArrayExpression", elements: n, span: { start: e, end: i } };
}
function ye(t) {
  let e = li(t);
  if (t.match("|")) {
    let n = [e];
    do n.push(li(t));
    while (t.match("|"));
    return {
      kind: "OrPattern",
      patterns: n,
      span: { start: e.span.start, end: n[n.length - 1].span.end },
    };
  }
  return e;
}
function li(t) {
  if (t.match("_")) return { kind: "WildcardPattern", span: t.previous().span };
  if (t.match("NUMBER"))
    return {
      kind: "LiteralPattern",
      literal: {
        kind: "NumberLiteral",
        value: parseFloat(t.previous().value.replaceAll("_", "")),
        raw: t.previous().value,
        span: t.previous().span,
      },
      span: t.previous().span,
    };
  if (t.check("STRING")) {
    let e = t.parseStringLiteral();
    return { kind: "LiteralPattern", literal: e, span: e.span };
  }
  if (t.match("true", "false"))
    return {
      kind: "LiteralPattern",
      literal: {
        kind: "BooleanLiteral",
        value: t.previous().value === "true",
        span: t.previous().span,
      },
      span: t.previous().span,
    };
  if (t.match("UPPER_IDENTIFIER")) {
    let e = t.previous().span.start,
      n = {
        kind: "UpperIdentifier",
        name: t.previous().value,
        span: t.previous().span,
      },
      i = [];
    if (t.match("(")) {
      if (!t.check(")"))
        do i.push(ye(t));
        while (t.match(",") && !t.check(")"));
      t.consume(")", "Expected ')' after constructor pattern args");
    }
    return {
      kind: "ConstructorPattern",
      constructorName: n,
      args: i,
      span: { start: e, end: t.previous().span.end },
    };
  }
  if (t.match("IDENTIFIER"))
    return {
      kind: "VariablePattern",
      name: {
        kind: "Identifier",
        name: t.previous().value,
        span: t.previous().span,
      },
      span: t.previous().span,
    };
  if (t.match("{")) {
    let e = t.previous().span.start,
      n = [];
    t.skipNewlines();
    let i = t.match("INDENT");
    for (
      ;
      !t.check("}") &&
      !t.check("DEDENT") &&
      !t.isAtEnd() &&
      (t.skipNewlines(), !(t.check("}") || t.check("DEDENT")));
    ) {
      let s = t.match("..."),
        o = s ? t.previous().span.start : void 0,
        a = t.parseIdentifier(),
        c;
      (!s && t.match(":") && (c = ye(t)),
        n.push({
          kind: "RecordPatternField",
          key: a,
          pattern: c,
          isRest: s || void 0,
          span: { start: o ?? a.span.start, end: c ? c.span.end : a.span.end },
        }),
        t.match(","),
        t.skipNewlines());
    }
    (i && t.consume("DEDENT", "Expected unindent in record pattern"),
      t.skipNewlines());
    let r = t.consume("}", "Expected '}' after record pattern").span.end;
    return { kind: "RecordPattern", fields: n, span: { start: e, end: r } };
  }
  if (t.match("[")) {
    let e = t.previous().span.start,
      { elements: n, end: i } = fi(t, "]", "Expected ']' after array pattern");
    return { kind: "ArrayPattern", elements: n, span: { start: e, end: i } };
  }
  if (t.match("(")) {
    let e = t.previous().span.start,
      {
        elements: n,
        sawComma: i,
        end: r,
      } = fi(t, ")", "Expected ')' after tuple pattern");
    return !i && n.length === 1
      ? n[0]
      : { kind: "ArrayPattern", elements: n, span: { start: e, end: r } };
  }
  throw new b(`Unexpected pattern token '${t.peek().value}'`, t.peek().span);
}
function fi(t, e, n) {
  let i = [],
    r = !1;
  for (
    t.skipNewlines();
    !t.check(e) && !t.isAtEnd() && (t.skipNewlines(), !t.check(e));
  ) {
    if (t.match(",")) {
      ((r = !0), i.push({ kind: "WildcardPattern", span: t.previous().span }));
      continue;
    }
    if (t.match("...")) {
      let o = t.previous().span.start,
        a = ye(t);
      i.push({
        kind: "RestPattern",
        argument: a,
        span: { start: o, end: a.span.end },
      });
    } else i.push(ye(t));
    (t.match(",") && (r = !0), t.skipNewlines());
  }
  let s = t.consume(e, n).span.end;
  return { elements: i, sawComma: r, end: s };
}
function mi(t) {
  let e = ye(t);
  if (e.kind === "RecordPattern" || e.kind === "ArrayPattern") return e;
  throw new b("Expected object or array pattern", e.span);
}
function xe(t) {
  if (t.kind === "Identifier" || t.kind === "UpperIdentifier") return [t.name];
  if (t.kind === "VariablePattern") return [t.name.name];
  if (t.kind === "RecordPattern") {
    let e = [];
    for (let n of t.fields)
      n.pattern ? e.push(...xe(n.pattern)) : e.push(n.key.name);
    return e;
  }
  if (t.kind === "ArrayPattern") {
    let e = [];
    for (let n of t.elements) e.push(...xe(n));
    return e;
  }
  return t.kind === "RestPattern" ? xe(t.argument) : [];
}
function hi(t) {
  if (!t.check("{") && !t.check("[")) return !1;
  let e = [];
  for (let n = 0; n < 512; n++) {
    let i = t.peekAhead(n);
    if (i.type === "EOF") return !1;
    if (i.type === "{") e.push("}");
    else if (i.type === "[") e.push("]");
    else if (i.type === "}" || i.type === "]") {
      if (e.length === 0 || e[e.length - 1] !== i.type) return !1;
      if ((e.pop(), e.length === 0)) {
        let r = n + 1;
        for (; t.peekAhead(r).type === "NEWLINE";) r++;
        let s = t.peekAhead(r).type;
        return s === "=" || s === ":";
      }
    }
  }
  return !1;
}
function gi(t) {
  if (!t.check("{") && !t.check("[")) return !1;
  let e = [];
  for (let n = 0; n < 512; n++) {
    let i = t.peekAhead(n);
    if (i.type === "EOF") return !1;
    if (i.type === "{") e.push("}");
    else if (i.type === "[") e.push("]");
    else if (i.type === "}" || i.type === "]") {
      if (e.length === 0 || e[e.length - 1] !== i.type) return !1;
      if ((e.pop(), e.length === 0)) {
        let r = n + 1;
        for (; t.peekAhead(r).type === "NEWLINE";) r++;
        return t.peekAhead(r).type === "<-";
      }
    }
  }
  return !1;
}
var nt = class {
  scopes;
  constructor() {
    this.scopes = [
      { mutableVariables: new Set(), mutDraftVariables: new Set() },
    ];
  }
  reset() {
    this.scopes = [
      { mutableVariables: new Set(), mutDraftVariables: new Set() },
    ];
  }
  currentScope() {
    return this.scopes[this.scopes.length - 1];
  }
  enterScope() {
    this.scopes.push({
      mutableVariables: new Set(),
      mutDraftVariables: new Set(),
    });
  }
  exitScope() {
    this.scopes.length > 1 && this.scopes.pop();
  }
  addMutableVariable(e) {
    this.currentScope().mutableVariables.add(e);
  }
  addMutDraftVariable(e) {
    this.currentScope().mutDraftVariables.add(e);
  }
  isMutableVariable(e) {
    for (let n = this.scopes.length - 1; n >= 0; n--)
      if (this.scopes[n].mutableVariables.has(e)) return !0;
    return !1;
  }
  isMutDraftVariable(e) {
    for (let n = this.scopes.length - 1; n >= 0; n--)
      if (this.scopes[n].mutDraftVariables.has(e)) return !0;
    return !1;
  }
};
function pe(t) {
  let e = !1;
  t.match("NEWLINE") && (e = t.match("INDENT"));
  let n = t.parseExpression();
  return (e && (t.skipNewlines(), t.match("DEDENT")), n);
}
function Ei(t, e) {
  let { isBraced: n, requireExplicitReturn: i = !1 } = e;
  t.enterScope();
  try {
    let r = t.previous().span.start,
      s = [],
      o,
      a = !1;
    t.skipNewlines();
    let c = n ? t.match("INDENT") : !1,
      p = () =>
        n
          ? t.check("}") || t.check("DEDENT") || t.isAtEnd()
          : t.check("DEDENT") || t.isAtEnd();
    for (; !p() && (t.skipNewlines(), !p());)
      try {
        if (t.check("when")) {
          (s.push(t.parseWhenStatement()), t.skipNewlines());
          continue;
        }
        if (t.match("=>")) {
          let d = t.previous().span.start,
            l = pe(t);
          (t.consumeNewlineOrEof(),
            s.push({
              kind: "ReturnStatement",
              argument: l,
              span: { start: d, end: l.span.end },
            }),
            t.skipNewlines());
          continue;
        }
        if (t.isAssignmentStart()) {
          let d = t.parseAssignmentTarget();
          t.consume("=", "Expected '=' in assignment");
          let l = pe(t);
          (t.consumeNewlineOrEof(),
            s.push({
              kind: "AssignmentStatement",
              target: d,
              value: l,
              span: { start: d.span.start, end: l.span.end },
            }),
            t.skipNewlines());
          continue;
        }
        if (
          t.check("mut") ||
          (t.check("IDENTIFIER") &&
            (t.peekAhead(1).type === "=" || t.peekAhead(1).type === ":")) ||
          (t.check("_") && t.peekAhead(1).type === "=") ||
          t.isDestructuringBindingStart()
        ) {
          if (t.check("_")) {
            let d = t.peek().span.start;
            (t.advance(), t.advance());
            let l = pe(t);
            (t.consumeNewlineOrEof("Expected newline"),
              s.push({
                kind: "BindingDeclaration",
                isMut: !1,
                id: {
                  kind: "Identifier",
                  name: "_",
                  span: { start: d, end: l.span.end },
                },
                init: l,
                span: { start: d, end: l.span.end },
              }));
          } else {
            let d = t.parseBindingDeclaration();
            if (n) s.push(d);
            else if ((t.skipNewlines(), t.check("DEDENT"))) {
              if (i) throw ((a = !0), new b(Ue, d.span));
              (s.push(d),
                (d.id.kind === "Identifier" ||
                  d.id.kind === "UpperIdentifier") &&
                  (o = d.id));
              break;
            } else s.push(d);
          }
          t.skipNewlines();
          continue;
        }
        let u = t.parseExpression();
        if ((t.skipNewlines(), p())) {
          let d = s.length === 0;
          if (
            i &&
            !d &&
            u.kind !== "MatchExpression" &&
            u.kind !== "EffectBlockExpression"
          )
            throw ((a = !0), new b(Ue, u.span));
          o = u;
          break;
        } else
          s.push({ kind: "ExpressionStatement", expression: u, span: u.span });
      } catch (u) {
        if (u instanceof b) (t.diagnostics.push(u), t.synchronize());
        else throw u;
      }
    if (i && !a && !o && s.at(-1)?.kind !== "ReturnStatement")
      throw new b(Ue, { start: r, end: t.previous().span.end });
    if (n) {
      (c && t.consume("DEDENT", "Expected unindent after brace block"),
        t.skipNewlines());
      let u = t.consume("}", "Expected '}' after block").span.end;
      return {
        kind: "BlockStatement",
        statements: s,
        finalExpression: o,
        span: { start: r, end: u },
      };
    } else {
      t.consume("DEDENT", "Expected unindent after function body");
      let u = {
        kind: "Identifier",
        name: "_error",
        span: { start: t.previous().span.start, end: t.previous().span.end },
      };
      return {
        kind: "BlockStatement",
        statements: s,
        finalExpression: o ?? (s.length === 0 ? u : void 0),
        span: {
          start:
            s[0]?.span.start || (o ? o.span.start : t.previous().span.start),
          end: (o ?? u).span.end,
        },
      };
    }
  } finally {
    t.exitScope();
  }
}
function yi(t, e = !1) {
  return Ei(t, { isBraced: !0, requireExplicitReturn: e });
}
function zt(t, e = !1) {
  return Ei(t, { isBraced: !1, requireExplicitReturn: e });
}
function ki(t, e = !1) {
  t.functionDepth++;
  try {
    if (t.isBraceBlock())
      throw new b(
        "Braced function bodies are not supported; use indentation or an expression",
        t.peek().span,
      );
    return t.match("NEWLINE")
      ? t.check("match") || t.check("effect")
        ? t.parseExpression()
        : (t.consume("INDENT", "Expected indent for function body block"),
          zt(t, e))
      : t.parseExpression();
  } finally {
    t.functionDepth--;
  }
}
function Ti(t) {
  let e = t.consume("when", "Expected 'when'").span.start,
    n;
  if (
    (t.match("(")
      ? ((n = t.parseExpression()),
        t.consume(")", "Expected ')' after when condition"))
      : (n = t.parseExpression()),
    t.match("=>"))
  ) {
    if (t.functionDepth === 0)
      throw new b(
        "Early return 'when (...) =>' is rejected outside function context",
        t.previous().span,
      );
    let i = pe(t);
    return (
      t.consumeNewlineOrEof(),
      {
        kind: "WhenStatement",
        condition: n,
        consequent: i,
        isEarlyReturn: !0,
        span: { start: e, end: i.span.end },
      }
    );
  }
  if (t.check("{")) {
    t.consume("{", "Expected '{'");
    let i = t.parseBraceBlock();
    return {
      kind: "WhenStatement",
      condition: n,
      consequent: i,
      isEarlyReturn: !1,
      span: { start: e, end: i.span.end },
    };
  }
  if (t.match("NEWLINE")) {
    t.consume("INDENT", "Expected indent for when block");
    let i = t.parseIndentedBlock();
    return {
      kind: "WhenStatement",
      condition: n,
      consequent: i,
      isEarlyReturn: !1,
      span: { start: e, end: i.span.end },
    };
  }
  throw new b(
    "Expected '=>' or conditional block '{ ... }' after when condition",
    t.peek().span,
  );
}
function Si(t) {
  let e = t.previous().span.start,
    n = !1;
  (t.match("(") &&
    (t.check("IDENTIFIER") &&
      t.peek().value === "unscoped" &&
      (t.advance(), (n = !0)),
    t.consume(")", "Expected ')' after effect options")),
    t.consume(
      "{",
      "Expected '{' after 'effect' (effect blocks require braces)",
    ));
  let i = t.parsingBraceEffect;
  ((t.parsingBraceEffect = !0), t.enterScope());
  try {
    let r = [],
      s,
      o = () => t.check("}");
    for (; !o() && !t.isAtEnd();) {
      for (t.skipNewlines(); t.match("INDENT") || t.match("DEDENT"););
      if (o()) break;
      if (t.match("=>")) {
        for (
          s = pe(t), t.skipNewlines();
          t.match("INDENT") || t.match("DEDENT");
        );
        if (!o() && !t.isAtEnd())
          throw new b(
            "Effect block return must be the final statement",
            s.span,
          );
        break;
      } else if (t.check("when")) r.push(t.parseWhenStatement());
      else if (t.check("_") && t.peekAhead(1).type === "<-") {
        (t.advance(), t.advance());
        let a = pe(t);
        (t.consumeNewlineOrEof("Expected newline after discard bind"),
          r.push({
            kind: "EffectDiscardStatement",
            effect: a,
            span: { start: a.span.start, end: a.span.end },
          }));
      } else if (
        (t.check("IDENTIFIER") && t.peekAhead(1).type === "<-") ||
        t.isDestructuringEffectBindStart()
      ) {
        let a =
          t.check("{") || t.check("[")
            ? t.parseBindingPattern()
            : t.parseIdentifier();
        t.consume("<-", "Expected '<-' in effect bind");
        let c = pe(t);
        (t.consumeNewlineOrEof("Expected newline after effect bind"),
          r.push({
            kind: "EffectBindStatement",
            id: a,
            effect: c,
            span: { start: a.span.start, end: c.span.end },
          }));
      } else if (t.isAssignmentStart()) {
        let a = t.parseAssignmentTarget();
        t.consume("=", "Expected '=' in assignment");
        let c = pe(t);
        (t.consumeNewlineOrEof(),
          r.push({
            kind: "AssignmentStatement",
            target: a,
            value: c,
            span: { start: a.span.start, end: c.span.end },
          }),
          t.skipNewlines());
        continue;
      } else if (
        t.check("mut") ||
        (t.check("IDENTIFIER") &&
          (t.peekAhead(1).type === "=" || t.peekAhead(1).type === ":")) ||
        (t.check("_") && t.peekAhead(1).type === "=") ||
        t.isDestructuringBindingStart()
      )
        if (t.check("_")) {
          let a = t.peek().span.start;
          (t.advance(), t.advance());
          let c = pe(t);
          (t.consumeNewlineOrEof("Expected newline"),
            r.push({
              kind: "BindingDeclaration",
              isMut: !1,
              id: {
                kind: "Identifier",
                name: "_",
                span: { start: a, end: c.span.end },
              },
              init: c,
              span: { start: a, end: c.span.end },
            }));
        } else {
          let a = t.parseBindingDeclaration();
          r.push(a);
        }
      else {
        let a = t.parseExpression();
        for (t.skipNewlines(); t.match("INDENT") || t.match("DEDENT"););
        throw o() ? new b(Qe, a.span) : new b(Ot, a.span);
      }
    }
    if ((t.consume("}", "Expected '}' to close effect block"), !s))
      throw new b(Qe, { start: e, end: t.previous().span.end });
    return {
      kind: "EffectBlockExpression",
      body: r,
      finalExpression: s,
      unscoped: n,
      span: { start: e, end: s.span.end },
    };
  } finally {
    ((t.parsingBraceEffect = i), t.exitScope());
  }
}
function $i(t) {
  t.enterScope();
  try {
    let e = t.previous().span.start,
      n;
    t.match("(") &&
      (t.check("IDENTIFIER") &&
      t.peek().value === "concurrency" &&
      t.peekAhead(1).type === "="
        ? (t.advance(), t.advance(), (n = t.parseExpression()))
        : t.check(")") || (n = t.parseExpression()),
      t.consume(")", "Expected ')' after par options"));
    let i = t.match("{");
    i ||
      (t.consume("NEWLINE", "Expected newline or '{' after 'par'"),
      t.consume("INDENT", "Expected indent after 'par'"));
    let r = [],
      s,
      o = !1,
      a = () => (i ? t.check("}") : t.check("DEDENT"));
    for (; !a() && !t.isAtEnd();) {
      if ((t.skipNewlines(), i))
        for (; t.match("INDENT") || t.match("DEDENT"););
      if (a()) break;
      if (t.match("=>")) {
        if (((s = t.parseExpression()), (o = !0), t.skipNewlines(), i))
          for (; t.match("INDENT") || t.match("DEDENT"););
        if (!a())
          throw new b("Par block return must be the final statement", s.span);
        break;
      } else if (t.check("when")) {
        let p = t.advance();
        throw new b(
          "Early return 'when (...) =>' is rejected inside 'par' blocks because it leaves sibling fibers in an ambiguous state",
          p.span,
        );
      } else if (t.check("_") && t.peekAhead(1).type === "<-") {
        (t.advance(), t.advance());
        let p = t.parseExpression();
        (t.consumeNewlineOrEof("Expected newline after discard bind"),
          r.push({
            kind: "EffectDiscardStatement",
            effect: p,
            span: { start: p.span.start, end: p.span.end },
          }));
      } else if (
        (t.check("IDENTIFIER") && t.peekAhead(1).type === "<-") ||
        t.isDestructuringEffectBindStart()
      ) {
        let p =
          t.check("{") || t.check("[")
            ? t.parseBindingPattern()
            : t.parseIdentifier();
        t.consume("<-", "Expected '<-' in effect bind");
        let u = t.parseExpression();
        (t.consumeNewlineOrEof("Expected newline after effect bind"),
          r.push({
            kind: "EffectBindStatement",
            id: p,
            effect: u,
            span: { start: p.span.start, end: u.span.end },
          }));
      } else if (t.check("IDENTIFIER") && t.peekAhead(1).type === "=") {
        let p = t.parseIdentifier();
        t.consume("=", "Expected '=' in assignment");
        let u = t.parseExpression();
        (t.consumeNewlineOrEof("Expected newline after assignment"),
          r.push({
            kind: "BindingDeclaration",
            isMut: !1,
            id: p,
            init: u,
            span: { start: p.span.start, end: u.span.end },
          }));
      } else {
        let p = t.parseExpression();
        (t.consumeNewlineOrEof("Expected newline after effect statement"),
          r.push({
            kind: "EffectDiscardStatement",
            effect: p,
            span: { start: p.span.start, end: p.span.end },
          }));
      }
    }
    i
      ? t.consume("}", "Expected '}' to close par block")
      : t.consume("DEDENT", "Expected dedent to close par block");
    let c = s ?? {
      kind: "RecordExpression",
      entries: r.flatMap((p) =>
        p.kind !== "EffectBindStatement"
          ? []
          : t
              .collectPatternVariables(p.id)
              .map((u) => ({
                kind: "ShorthandEntry",
                key: { kind: "Identifier", name: u, span: p.id.span },
                span: p.id.span,
              })),
      ),
      span: { start: e, end: t.previous().span.end },
    };
    return {
      kind: "ParBlockExpression",
      concurrency: n,
      body: r,
      finalExpression: c,
      hasExplicitReturn: o,
      span: { start: e, end: c.span.end },
    };
  } finally {
    t.exitScope();
  }
}
function bi(t) {
  if (!t.check("{")) return !1;
  let e = 1;
  for (; t.current + e < t.tokens.length;) {
    let i = t.tokens[t.current + e].type;
    if (i === "NEWLINE" || i === "INDENT") e++;
    else break;
  }
  if (t.current + e >= t.tokens.length) return !1;
  let n = t.tokens[t.current + e];
  if (n.type === "..." || n.type === "}") return !1;
  if (
    n.type === "when" ||
    n.type === "mut" ||
    n.type === "=>" ||
    (t.current + e + 1 < t.tokens.length &&
      t.tokens[t.current + e + 1].type === "=")
  )
    return !0;
  for (; t.current + e < t.tokens.length;) {
    let i = t.tokens[t.current + e];
    if (i.type === "}" || i.type === "DEDENT") break;
    if (i.type === "=>" || i.type === "when" || i.type === "mut") return !0;
    if (i.type === "...") return !1;
    if (i.type === ":") {
      let r = e + 1,
        s = !1;
      for (; t.current + r < t.tokens.length;) {
        let o = t.tokens[t.current + r];
        if (
          o.type === "NEWLINE" ||
          o.type === "," ||
          o.type === "}" ||
          o.type === "DEDENT"
        )
          break;
        if (o.type === "=") {
          s = !0;
          break;
        }
        r++;
      }
      if (!s) return !1;
    }
    if (i.type === "NEWLINE") break;
    e++;
  }
  return !0;
}
function Ni(t) {
  if (!t.check("IDENTIFIER")) return !1;
  let e = 1,
    n = !1;
  for (;;) {
    let i = t.peekAhead(e).type;
    if (i === ".") {
      ((n = !0), (e += 2));
      continue;
    }
    if (i === "[") {
      ((n = !0), e++);
      let r = 1;
      for (; r > 0 && t.peekAhead(e).type !== "EOF";)
        (t.peekAhead(e).type === "[" && r++,
          t.peekAhead(e).type === "]" && r--,
          e++);
      continue;
    }
    break;
  }
  return (
    t.peekAhead(e).type === "=" &&
    (t.isMutableVariable(t.peek().value) ||
      (n && t.isMutDraftVariable(t.peek().value)))
  );
}
function Ri(t) {
  let e = t.parsePostfix();
  if (e.kind === "Identifier" || e.kind === "IndexExpression") return e;
  if (e.kind === "MemberExpression") {
    let n = [],
      i = e;
    for (; i.kind === "MemberExpression";)
      (n.unshift(i.property), (i = i.object));
    if (i.kind !== "Identifier" && i.kind !== "UpperIdentifier")
      throw new b(
        "Invalid assignment target: member assignment on indexed or complex expressions is not supported",
        e.span,
      );
    return (n.unshift(i), { kind: "DotPathExpression", path: n, span: e.span });
  }
  throw new b("Invalid assignment target", e.span);
}
function G(t) {
  return Kt(t);
}
function Kt(t) {
  let e = it(t);
  if (!t.check("|")) return e;
  let n = [e];
  for (; t.match("|");) n.push(it(t));
  return {
    kind: "UnionTypeNode",
    types: n,
    span: { start: e.span.start, end: n[n.length - 1].span.end },
  };
}
function it(t) {
  let e = rt(t);
  if (!t.check("&")) return e;
  let n = [e];
  for (; t.match("&");) n.push(rt(t));
  return {
    kind: "IntersectionTypeNode",
    types: n,
    span: { start: e.span.start, end: n[n.length - 1].span.end },
  };
}
function rt(t) {
  let e = t.peek().span.start,
    n;
  if ((t.check("<") && Zt(t) && (n = st(t)), t.check("(")))
    if (
      n !== void 0 ||
      (t.peekAhead(1).type === ")" && t.peekAhead(2).type === "=>") ||
      t.peekAhead(1).type === "..." ||
      (t.peekAhead(1).type === "IDENTIFIER" &&
        (t.peekAhead(2).type === ":" ||
          (t.peekAhead(2).type === "?" && t.peekAhead(3).type === ":")))
    ) {
      t.advance();
      let r = [];
      if (!t.check(")"))
        do {
          let o = !1,
            a;
          t.match("...") && ((o = !0), (a = t.previous().span));
          let c;
          if (
            (t.check("{") || t.check("[")
              ? (c = t.parseBindingPattern())
              : (c = t.parseIdentifier()),
            t.match("?"))
          )
            throw new b(
              "Optional '?' parameter syntax is disabled in FunkScript; use 'Option<T>' instead",
              t.previous().span,
            );
          t.consume(":", "Expected ':' after param name");
          let p = G(t);
          r.push({
            kind: "Parameter",
            name: c,
            typeAnnotation: p,
            isRest: o ? !0 : void 0,
            span: { start: a ? a.start : c.span.start, end: p.span.end },
          });
        } while (t.match(",") && !t.check(")"));
      if (
        (t.consume(")", "Expected ')'"),
        t.validateValueParameters(r),
        !t.match("=>"))
      )
        throw new b("Expected '=>' in function type", t.peek().span);
      let s = G(t);
      return {
        kind: "FunctionTypeNode",
        typeParams: n,
        params: r,
        returnType: s,
        span: { start: e, end: s.span.end },
      };
    } else {
      let r = t.advance().span.start,
        s = G(t),
        o = t.consume(")", "Expected ')'").span.end,
        a = {
          kind: "ParenthesizedTypeNode",
          typeNode: s,
          span: { start: r, end: o },
        };
      for (; t.match("[");) {
        let c = G(t),
          p = t.consume("]", "Expected ']' after index type").span.end;
        a = {
          kind: "IndexedAccessTypeNode",
          objectType: a,
          indexType: c,
          span: { start: a.span.start, end: p },
        };
      }
      return a;
    }
  if (n)
    throw new b("Expected '(' after generic type parameters", t.peek().span);
  return Qt(t);
}
function Qt(t) {
  if (t.match("STRING", "NUMBER", "true", "false")) {
    let s = t.previous();
    return {
      kind: "LiteralTypeNode",
      value:
        s.type === "STRING"
          ? s.value
          : s.type === "NUMBER"
            ? Number(s.value.replaceAll("_", ""))
            : s.type === "true",
      span: s.span,
    };
  }
  if (t.match("{")) {
    let s = t.previous().span.start,
      o = [];
    t.recordTypeDepth++;
    try {
      t.skipNewlines();
      let a = t.match("INDENT");
      for (
        ;
        !t.check("}") &&
        !t.check("DEDENT") &&
        !t.isAtEnd() &&
        (t.skipNewlines(), !(t.check("}") || t.check("DEDENT")));
      ) {
        let p = t.parseRecordKeyIdentifier();
        if (t.match("?"))
          throw new b(
            "Optional '?' field syntax is disabled in FunkScript; use 'Option<T>' or a default value '= default'",
            t.previous().span,
          );
        t.consume(":", "Expected ':' after field name");
        let u = G(t),
          d = t.match("=") ? t.parseExpression() : void 0;
        if (d && (!t.allowDefaultedRecordFields || t.recordTypeDepth !== 1))
          throw new b(
            "Defaulted record fields are supported only on direct function parameters",
            p.span,
          );
        (o.push({
          kind: "RecordTypeField",
          name: p,
          typeAnnotation: u,
          optional: !1,
          defaultValue: d,
          span: { start: p.span.start, end: (d ?? u).span.end },
        }),
          t.match(","),
          t.skipNewlines());
      }
      (a && t.consume("DEDENT", "Expected unindent in record type"),
        t.skipNewlines());
      let c = t.consume("}", "Expected '}'").span.end;
      return { kind: "RecordTypeNode", fields: o, span: { start: s, end: c } };
    } finally {
      t.recordTypeDepth--;
    }
  }
  if (t.match("ts")) {
    let s = t.previous().span.start,
      o = t.consumeTsCode();
    return {
      kind: "TsEscapeTypeNode",
      code: o.value,
      span: { start: s, end: o.span.end },
    };
  }
  if (
    t.check("UPPER_IDENTIFIER") &&
    t.peek().value === "Effect" &&
    t.peekAhead(1).type === "<"
  )
    return Yt(t);
  if (t.check("IDENTIFIER") && t.peek().value === "typeof") {
    let s = t.advance().span.start,
      o = t.parsePrimary();
    for (; t.match(".");) {
      let c = t.parsePropertyIdentifier();
      o = {
        kind: "MemberExpression",
        object: o,
        property: c,
        span: { start: o.span.start, end: c.span.end },
      };
    }
    let a = {
      kind: "TypeQueryNode",
      expr: o,
      span: { start: s, end: o.span.end },
    };
    for (; t.match("[");) {
      let c = G(t),
        p = t.consume("]", "Expected ']' after index type").span.end;
      a = {
        kind: "IndexedAccessTypeNode",
        objectType: a,
        indexType: c,
        span: { start: a.span.start, end: p },
      };
    }
    return a;
  }
  if (!t.check("UPPER_IDENTIFIER"))
    throw new b(
      "Type names must begin with an uppercase letter (for example String or Number); use ts for TypeScript types",
      t.peek().span,
    );
  let e = t.parseUpperIdentifier(),
    n = [e];
  for (; t.match(".");) n.push(t.parsePropertyIdentifier());
  let i;
  if (t.match("<")) {
    i = [];
    do i.push(G(t));
    while (t.match(",") && !t.check(">"));
    t.consume(">", "Expected '>' after type arguments");
  }
  let r =
    n.length > 1
      ? {
          kind: "QualifiedTypeReferenceNode",
          parts: n,
          typeArgs: i,
          span: { start: e.span.start, end: t.previous().span.end },
        }
      : {
          kind: "TypeReferenceNode",
          name: e,
          typeArgs: i,
          span: { start: e.span.start, end: t.previous().span.end },
        };
  for (; t.match("[");) {
    let s = G(t),
      o = t.consume("]", "Expected ']' after index type").span.end;
    r = {
      kind: "IndexedAccessTypeNode",
      objectType: r,
      indexType: s,
      span: { start: r.span.start, end: o },
    };
  }
  return r;
}
function Yt(t) {
  let e = t.advance().span.start;
  t.consume("<", "Expected '<' after Effect");
  let n = G(t),
    i,
    r;
  return (
    t.match(",") && ((i = G(t)), t.match(",") && (r = G(t))),
    t.consume(">", "Expected '>' after Effect type args"),
    {
      kind: "EffectTypeNode",
      success: n,
      error: i,
      requirements: r,
      span: { start: e, end: t.previous().span.end },
    }
  );
}
function Pi(t) {
  let e = t.peek().span.start,
    n = st(t),
    i = t.parsePrimary();
  if (i.kind !== "FunctionExpression")
    throw new b("Expected a function after generic type parameters", i.span);
  if (i.typeParams?.length)
    throw new b("Generic type parameters may be declared only once", n[0].span);
  return ((i.typeParams = n), (i.span = { start: e, end: i.span.end }), i);
}
function Zt(t) {
  if (!t.check("<")) return !1;
  let e = 1;
  for (let n = 1; n < 512; n++) {
    let i = t.peekAhead(n);
    if (i.type === "EOF" || i.type === "NEWLINE") return !1;
    if (i.type === "<") e++;
    else if (i.type === ">" && (e--, e === 0)) {
      if (t.peekAhead(n + 1).type !== "(") return !1;
      let r = 1;
      for (let s = n + 2; s < 1024; s++) {
        let o = t.peekAhead(s);
        if (o.type === "EOF" || o.type === "NEWLINE") return !1;
        if (o.type === "(") r++;
        else if (o.type === ")" && (r--, r === 0))
          return (
            t.peekAhead(s + 1).type === "=>" || t.peekAhead(s + 1).type === ":"
          );
      }
      return !1;
    }
  }
  return !1;
}
function st(t) {
  t.consume("<", "Expected '<'");
  let e = [];
  do {
    let n = t.parseUpperIdentifier(),
      i;
    (t.check("IDENTIFIER") &&
      t.peek().value === "extends" &&
      (t.advance(), (i = G(t))),
      e.push({
        kind: "TypeParameter",
        name: n,
        constraint: i,
        span: { start: n.span.start, end: i?.span.end ?? n.span.end },
      }));
  } while (t.match(",") && !t.check(">"));
  return (t.consume(">", "Expected '>'"), e);
}
var Pe = class {
  constructor(e, n = "<anonymous>", i = "", r) {
    this.tokens = e;
    this.options = { ...r };
  }
  tokens;
  current = 0;
  diagnostics = [];
  functionDepth = 0;
  scopeStack = new nt();
  enterScope() {
    this.scopeStack.enterScope();
  }
  exitScope() {
    this.scopeStack.exitScope();
  }
  addMutableVariable(e) {
    this.scopeStack.addMutableVariable(e);
  }
  addMutDraftVariable(e) {
    this.scopeStack.addMutDraftVariable(e);
  }
  isMutableVariable(e) {
    return this.scopeStack.isMutableVariable(e);
  }
  isMutDraftVariable(e) {
    return this.scopeStack.isMutDraftVariable(e);
  }
  parseBindingPattern() {
    return mi(this);
  }
  parsingBraceEffect = !1;
  hasDefaultExport = !1;
  allowDefaultedRecordFields = !1;
  recordTypeDepth = 0;
  newlineContinuationDepth = 0;
  options;
  getDiagnostics() {
    return this.diagnostics;
  }
  synchronize() {
    for (; !this.isAtEnd();) {
      if (this.peek().type === "DEDENT") return;
      let e = this.advance();
      if (e.type === "NEWLINE" || e.type === "}") return;
    }
  }
  parse(e = !0) {
    let i =
      (typeof e == "boolean" ? { throwOnError: e } : (e ?? {})).throwOnError ??
      this.options.throwOnError ??
      !0;
    ((this.hasDefaultExport = !1), this.scopeStack.reset());
    let r = this.peek().span.start,
      s = [];
    for (this.skipNewlines(); !this.isAtEnd();)
      if (!this.match("DEDENT")) {
        try {
          s.push(this.parseTopLevelDeclaration());
        } catch (a) {
          if (a instanceof b) (this.diagnostics.push(a), this.synchronize());
          else throw a;
        }
        this.skipNewlines();
      }
    let o = this.previous()?.span.end ?? r;
    if (i && this.diagnostics.length > 0) {
      let a = this.diagnostics[0];
      throw ((a.diagnostics = this.diagnostics), a);
    }
    return { kind: "Program", body: s, span: { start: r, end: o } };
  }
  parseTopLevelDeclaration() {
    return oi(this);
  }
  isExportFrom() {
    return Bt(this);
  }
  parseExportFrom(e) {
    return Ft(this, e);
  }
  parseExportDefaultDeclaration(e) {
    return Lt(this, e);
  }
  parseDeclaration(e = !1, n = !1) {
    return Ze(this, e, n);
  }
  consumeTsCode() {
    return this.consume("TS_CODE", "Expected '{ ... }' after 'ts'");
  }
  parseImportDeclaration() {
    return Mt(this);
  }
  parseImportSource() {
    return Re(this);
  }
  parseSchemaDeclaration(e = !1, n) {
    return je(this, e, n);
  }
  parseTsDerivedSchema() {
    return Ut(this);
  }
  parseSchemaBody() {
    return jt(this);
  }
  parseImportedTsSchema() {
    return xt(this);
  }
  parseRecordSchema() {
    return Jt(this);
  }
  parseStructuralUnionSchema() {
    return Wt(this);
  }
  parseTaggedUnionSchema() {
    return Vt(this);
  }
  parseErrorDeclaration() {
    return Gt(this);
  }
  parseServiceDeclaration() {
    return Xt(this);
  }
  parseBindingDeclaration(e = !1) {
    return et(this, e);
  }
  toPattern(e) {
    return e.kind === "Identifier" || e.kind === "UpperIdentifier"
      ? { kind: "VariablePattern", name: e, span: e.span }
      : e;
  }
  expressionToBindingTarget(e) {
    if (e.kind === "Identifier" || e.kind === "UpperIdentifier") return e;
    if (e.kind === "Placeholder")
      return { kind: "Identifier", name: "_", span: e.span };
    if (e.kind === "RecordExpression") {
      let n = [];
      for (let i of e.entries)
        if (i.kind === "SpreadEntry") {
          if (i.argument.kind !== "Identifier") return null;
          n.push({
            kind: "RecordPatternField",
            key: i.argument,
            isRest: !0,
            span: i.span,
          });
        } else if (i.kind === "ShorthandEntry")
          n.push({ kind: "RecordPatternField", key: i.key, span: i.span });
        else if (i.kind === "FieldEntry") {
          let r = this.expressionToBindingTarget(i.value);
          if (!r) return null;
          n.push({
            kind: "RecordPatternField",
            key: i.key,
            pattern: this.toPattern(r),
            span: i.span,
          });
        } else return null;
      return { kind: "RecordPattern", fields: n, span: e.span };
    }
    if (e.kind === "ArrayExpression") {
      let n = [];
      for (let i of e.elements)
        if (i.kind === "SpreadElement") {
          let r = this.expressionToBindingTarget(i.argument);
          if (!r) return null;
          n.push({
            kind: "RestPattern",
            argument: this.toPattern(r),
            span: i.span,
          });
        } else {
          let r = this.expressionToBindingTarget(i);
          if (!r) return null;
          n.push(this.toPattern(r));
        }
      return { kind: "ArrayPattern", elements: n, span: e.span };
    }
    return null;
  }
  parseValueParameter(e, n = !1, i = !1) {
    if (this.match("?"))
      throw new b(
        "Optional '?' parameter syntax is disabled in FunkScript; use 'Option<T>' or a default value '= default'",
        this.previous().span,
      );
    let r;
    if (this.match(":")) {
      let o = this.allowDefaultedRecordFields;
      this.allowDefaultedRecordFields = this.check("{");
      try {
        r = this.parseTypeNode();
      } finally {
        this.allowDefaultedRecordFields = o;
      }
    }
    let s = this.match("=") ? this.parseExpression() : void 0;
    return {
      kind: "Parameter",
      name: e,
      typeAnnotation: r,
      defaultValue: s,
      isRest: i ? !0 : void 0,
      span: n ? e.span : { start: e.span.start, end: (s ?? r ?? e).span.end },
    };
  }
  validateValueParameters(e) {
    for (let n = 0; n < e.length; n++)
      if (e[n].isRest) {
        if (n !== e.length - 1)
          throw new b(
            "A rest parameter must be the last parameter in a parameter list",
            e[n].span,
          );
        if (e[n].defaultValue)
          throw new b(
            "A rest parameter cannot have a default value",
            e[n].span,
          );
      }
  }
  parseWhenStatement() {
    return Ti(this);
  }
  parseExpression() {
    return ai(this, {
      logical: () => new Ye(this).parseLogicalOr(),
      mut: () => this.parseMutBlock(),
      match: (e) => this.parseMatchExpression(!0, e),
    });
  }
  parseMutBlock() {
    let e = this.previous().span.start;
    this.consume("(", "Expected '(' after 'mut'");
    let n = this.parseIdentifier();
    if (
      (this.consume(")", "Expected ')' after draft param"), !this.match("=>"))
    )
      throw new b("Expected '=>' in mut block", this.peek().span);
    (this.enterScope(), this.addMutDraftVariable(n.name));
    let i;
    try {
      i = this.parseFunctionBody();
    } finally {
      this.exitScope();
    }
    return {
      kind: "MutBlockExpression",
      draftParam: n,
      body: i,
      span: { start: e, end: i.span.end },
    };
  }
  skipLayoutTokens() {
    for (this.skipNewlines(); this.match("INDENT") || this.match("DEDENT"););
    this.skipNewlines();
  }
  skipContinuationLayout() {
    (this.check("NEWLINE") && this.startsBindingOnNextLine()) ||
      this.skipLayoutTokens();
  }
  startsBindingOnNextLine() {
    let e = 0,
      n = !1;
    for (
      ;
      this.peekAhead(e).type === "NEWLINE" ||
      this.peekAhead(e).type === "INDENT" ||
      this.peekAhead(e).type === "DEDENT";
    )
      (this.peekAhead(e).type === "NEWLINE" && (n = !0), e++);
    if (!n) return !1;
    let i = this.peekAhead(e),
      r = e;
    return (
      i.type === "export" && r++,
      this.peekAhead(r).type !== "IDENTIFIER" ||
      this.peekAhead(r + 1).type !== "="
        ? !1
        : i.span.start.column <= this.currentLineIndentColumn()
    );
  }
  currentLineIndentColumn() {
    let e = this.previous().span.start.line,
      n = this.current - 1,
      i = this.tokens[n]?.span.start.column ?? 1;
    for (; n > 0;) {
      let r = this.tokens[n - 1];
      if (r.span.start.line !== e) break;
      (n--,
        r.type !== "NEWLINE" &&
          r.type !== "INDENT" &&
          r.type !== "DEDENT" &&
          (i = r.span.start.column));
    }
    return i;
  }
  matchContinuation(...e) {
    if (this.newlineContinuationDepth > 0 && this.check("NEWLINE")) {
      let n = 1;
      for (
        ;
        this.peekAhead(n).type === "NEWLINE" ||
        this.peekAhead(n).type === "INDENT" ||
        this.peekAhead(n).type === "DEDENT";
      )
        n++;
      if (!e.includes(this.peekAhead(n).type)) return !1;
      this.skipLayoutTokens();
    }
    return this.match(...e);
  }
  withNewlineContinuation(e) {
    this.newlineContinuationDepth += 1;
    try {
      return e();
    } finally {
      this.newlineContinuationDepth -= 1;
    }
  }
  parseOptionalReturnTypeWithArrow() {
    let e,
      n = !1;
    return (
      this.match(":")
        ? (e = this.parseTypeNode())
        : this.check("=>") &&
          this.peekAhead(1).type === "UPPER_IDENTIFIER" &&
          (this.peekAhead(2).type === "=>" ||
            this.peekAhead(2).type === "NEWLINE") &&
          (this.advance(),
          (n = !0),
          (e = this.parseTypeNode()),
          this.match("=>")),
      { returnType: e, arrowConsumed: n }
    );
  }
  parsePostfix() {
    return ui(this);
  }
  parsePrimary() {
    return qt(this);
  }
  parseRecordLiteral() {
    return tt(this);
  }
  tryParseTupleScrutinee() {
    if (!this.check("(")) return;
    let e = this.current,
      n = this.advance().span.start;
    if (this.check(")")) {
      this.current = e;
      return;
    }
    this.skipNewlines();
    let i = this.parseExpression();
    if ((this.skipNewlines(), !this.match(","))) {
      this.current = e;
      return;
    }
    let r = [i];
    for (
      this.skipNewlines();
      !this.check(")") &&
      !this.isAtEnd() &&
      (r.push(this.parseExpression()), this.skipNewlines(), !!this.match(","));
    )
      this.skipNewlines();
    let s = this.consume(")", "Expected ')' after tuple match expression").span
      .end;
    return { kind: "ArrayExpression", elements: r, span: { start: n, end: s } };
  }
  parseMatchExpression(e = !1, n = !1) {
    let i = this.previous().span.start,
      r;
    if (
      (!e &&
        !this.check("|") &&
        !this.check("NEWLINE") &&
        !this.check("INDENT") &&
        (r = this.tryParseTupleScrutinee() ?? this.parseExpression()),
      n && !e && r === void 0)
    )
      throw new b("Expected Effect expression after 'catch'", this.peek().span);
    this.skipNewlines();
    let s = this.match("INDENT"),
      o = [],
      a = new Set(),
      c = (u) => {
        if (u.kind === "OrPattern") return u.patterns.flatMap(c);
        if (
          u.kind !== "ConstructorPattern" ||
          u.args.length > 1 ||
          (u.args.length === 1 &&
            u.args[0].kind !== "VariablePattern" &&
            u.args[0].kind !== "WildcardPattern")
        )
          throw new b(
            "Catch arms require a tag, optionally followed by a single error binding or '_'; guards are not supported",
            u.span,
          );
        return [u];
      },
      p = !e && r === void 0;
    for (; this.match("|");) {
      let u = this.previous().span.start,
        d;
      if (p)
        if (this.match("_"))
          d = { kind: "WildcardPattern", span: this.previous().span };
        else {
          let f = this.parseExpression();
          d = {
            kind: "LiteralPattern",
            literal: {
              kind: "BooleanLiteral",
              value: !0,
              rawExpr: f,
              span: f.span,
            },
            span: f.span,
          };
        }
      else d = this.parsePattern();
      let l;
      if ((this.match("when") && (l = this.parseExpression()), n)) {
        if (l)
          throw new b(
            "Catch arms require a tag, optionally followed by a single error binding or '_'; guards are not supported",
            l.span,
          );
        let f = c(d);
        for (let h of f) {
          let g = h.constructorName.name;
          if (a.has(g)) throw new b("Duplicate tag in catch arms", h.span);
          a.add(g);
        }
      }
      if (!this.match("=>"))
        throw new b("Expected '=>' in match arm", this.peek().span);
      let m = this.parseFunctionBody();
      if (
        (o.push({
          kind: "MatchArm",
          pattern: d,
          guard: l,
          body: m,
          span: { start: u, end: m.span.end },
        }),
        this.skipNewlines(),
        !this.check("|"))
      )
        break;
    }
    if (
      (s && this.consume("DEDENT", "Expected unindent after match arms"),
      n && o.length === 0)
    )
      throw new b("Expected at least one catch arm", this.peek().span);
    return {
      kind: "MatchExpression",
      scrutinee: r,
      isPipeline: e ? !0 : void 0,
      isCatch: n ? !0 : void 0,
      arms: o,
      span: { start: i, end: o[o.length - 1]?.span.end || i },
    };
  }
  parsePattern() {
    return ye(this);
  }
  parseEffectBlock() {
    return Si(this);
  }
  parseParBlock() {
    return $i(this);
  }
  isBraceBlock() {
    return bi(this);
  }
  isAssignmentStart() {
    return Ni(this);
  }
  parseAssignmentTarget() {
    return Ri(this);
  }
  collectPatternVariables(e) {
    return xe(e);
  }
  isDestructuringBindingStart() {
    return hi(this);
  }
  isDestructuringEffectBindStart() {
    return gi(this);
  }
  parseFunctionBody(e = !1) {
    return ki(this, e);
  }
  parseBraceBlock(e = !1) {
    return yi(this, e);
  }
  parseIndentedBlock(e = !1) {
    return zt(this, e);
  }
  parseTypeNode() {
    return G(this);
  }
  parseUnionType() {
    return Kt(this);
  }
  parseIntersectionType() {
    return it(this);
  }
  parseFunctionTypeNode() {
    return rt(this);
  }
  parsePrimaryType() {
    return Qt(this);
  }
  parseEffectTypeNode() {
    return Yt(this);
  }
  parseGenericFunctionExpression() {
    return Pi(this);
  }
  isGenericCallableStart() {
    return Zt(this);
  }
  parseTypeParameters() {
    return st(this);
  }
  parseJsxElement() {
    return Ht(this);
  }
  parseIdentifier() {
    let e = this.consume("IDENTIFIER", "Expected lowercase identifier");
    return { kind: "Identifier", name: e.value, span: e.span };
  }
  parseUpperIdentifier() {
    let e = this.consume("UPPER_IDENTIFIER", "Expected UpperCamel identifier");
    return { kind: "UpperIdentifier", name: e.value, span: e.span };
  }
  parseAnyIdentifier() {
    if (this.check("error")) {
      let e = this.advance();
      return { kind: "Identifier", name: e.value, span: e.span };
    }
    return this.check("UPPER_IDENTIFIER")
      ? this.parseUpperIdentifier()
      : this.parseIdentifier();
  }
  parsePropertyIdentifier() {
    if (this.check("error")) {
      let n = this.advance();
      return { kind: "Identifier", name: n.value, span: n.span };
    }
    if (this.check("UPPER_IDENTIFIER")) return this.parseUpperIdentifier();
    if (this.check("IDENTIFIER")) return this.parseIdentifier();
    let e = this.peek();
    if (Object.values(Ee).includes(e.type)) {
      let n = this.advance();
      return { kind: "Identifier", name: n.value, span: n.span };
    }
    return this.parseIdentifier();
  }
  parseRecordKeyIdentifier() {
    if (this.match("STRING")) {
      let n = this.previous();
      return { kind: "Identifier", name: n.value, span: n.span };
    }
    let e = this.parsePropertyIdentifier();
    return { kind: "Identifier", name: e.name, span: e.span };
  }
  parseStringLiteral() {
    let e = this.peek().span.start,
      n = [];
    if (this.match("STRING"))
      return {
        kind: "StringLiteral",
        parts: [{ kind: "StringRawPart", value: this.previous().value }],
        raw: `"${this.previous().value}"`,
        span: this.previous().span,
      };
    for (; this.check("STRING_PART") || this.check("INTERPOLATION_START");)
      if (this.match("STRING_PART"))
        n.push({ kind: "StringRawPart", value: this.previous().value });
      else if (this.match("INTERPOLATION_START")) {
        let i = this.parseExpression();
        (this.consume(
          "INTERPOLATION_END",
          "Expected '}' to close interpolation",
        ),
          n.push({ kind: "StringInterpolationPart", expression: i }));
      }
    return {
      kind: "StringLiteral",
      parts: n,
      raw: "",
      span: { start: e, end: this.previous().span.end },
    };
  }
  parseTemplateLiteral() {
    let e = this.peek().span.start,
      n = [];
    if (this.match("TEMPLATE_STRING"))
      return {
        kind: "TemplateLiteral",
        parts: [{ kind: "StringRawPart", value: this.previous().value }],
        raw: `\`${this.previous().value}\``,
        span: this.previous().span,
      };
    for (; this.check("TEMPLATE_PART") || this.check("INTERPOLATION_START");)
      if (this.match("TEMPLATE_PART"))
        n.push({ kind: "StringRawPart", value: this.previous().value });
      else if (this.match("INTERPOLATION_START")) {
        let i = this.parseExpression();
        (this.consume(
          "INTERPOLATION_END",
          "Expected '}' to close interpolation",
        ),
          n.push({ kind: "StringInterpolationPart", expression: i }));
      }
    return {
      kind: "TemplateLiteral",
      parts: n,
      raw: "",
      span: { start: e, end: this.previous().span.end },
    };
  }
  isTypeArgumentListBeforeTemplate() {
    if (!this.check("<")) return !1;
    let e = 1;
    for (let n = 1; n < 512; n++) {
      let i = this.peekAhead(n);
      if (i.type === "EOF" || i.type === "NEWLINE") return !1;
      if (i.type === "<") e++;
      else if (i.type === ">" && (e--, e === 0)) {
        let r = this.peekAhead(n + 1);
        return r.type === "TEMPLATE_STRING" || r.type === "TEMPLATE_PART";
      }
    }
    return !1;
  }
  parseTypeArguments() {
    this.consume("<", "Expected '<'");
    let e = [];
    do e.push(this.parseTypeNode());
    while (this.match(",") && !this.check(">"));
    return (this.consume(">", "Expected '>'"), e);
  }
  skipNewlines() {
    for (; this.match("NEWLINE"););
  }
  consumeNewlineOrEof(e = "Expected newline") {
    if (
      !(
        this.isAtEnd() ||
        this.check("DEDENT") ||
        this.check("}") ||
        this.previous().type === "DEDENT" ||
        this.previous().type === "}" ||
        this.previous().type === "NEWLINE"
      ) &&
      !(this.previous().span.end.line < this.peek().span.start.line)
    ) {
      if (this.match("NEWLINE")) {
        this.skipNewlines();
        return;
      }
      throw new b(
        `${e} (got '${this.peek().value}', expected NEWLINE)`,
        this.peek().span,
      );
    }
  }
  match(...e) {
    for (let n of e) if (this.check(n)) return (this.advance(), !0);
    return !1;
  }
  check(e) {
    return this.isAtEnd() ? e === "EOF" : this.peek().type === e;
  }
  advance() {
    return (this.isAtEnd() || this.current++, this.previous());
  }
  isAtEnd() {
    return this.peek().type === "EOF";
  }
  peek() {
    return this.tokens[this.current] || this.tokens[this.tokens.length - 1];
  }
  peekAhead(e) {
    return this.tokens[this.current + e] || this.tokens[this.tokens.length - 1];
  }
  previous() {
    return this.tokens[this.current - 1];
  }
  consume(e, n) {
    if (this.check(e)) return this.advance();
    throw new b(
      `${n} (got '${this.peek().value}', expected ${e})`,
      this.peek().span,
    );
  }
};
function Je(t) {
  let e = new Map();
  for (let n of t)
    if (
      (n.kind === "BindingDeclaration" && "name" in n.id && e.set(n.id.name, n),
      n.kind === "EffectBindStatement" &&
        n.id.kind === "Identifier" &&
        n.effect.kind === "CallExpression")
    ) {
      let { callee: i, args: r } = n.effect;
      if (
        i.kind === "MemberExpression" &&
        i.object.kind === "UpperIdentifier" &&
        i.object.name === "Effect"
      ) {
        let s;
        (i.property.name === "succeed" && (s = r[0]),
          i.property.name === "sync" &&
            r[0]?.kind === "FunctionExpression" &&
            r[0].params.length === 0 &&
            (s =
              r[0].body.kind === "BlockStatement"
                ? r[0].body.finalExpression
                : r[0].body),
          s && e.set(n.id.name, { init: s, isMut: !1 }));
      }
    }
  return e;
}
function Ii(t, e, n, i, r) {
  let s = n.flatMap((E) =>
    E.pattern.kind === "ConstructorPattern"
      ? [E.pattern.constructorName.name]
      : [],
  );
  if (new Set(s).size < 2) return;
  let o = [...t.taggedUnionVariants].filter(
      ([E, k]) => t.taggedUnionParameters.has(E) && s.every((S) => k.has(S)),
    ),
    a = o.filter(([E]) => !E.startsWith("import(")),
    c = a.length ? a : o;
  if (c.length !== 1) return;
  let [p] = c[0],
    u = e ?? r;
  if (
    (u?.kind === "Identifier" && t.localBindingScopes.some((E) => E.has(u.name))
      ? void 0
      : e
        ? t.getTypeNodeForExpression(e)
        : i) ||
    !u ||
    !en(t, u, t.taggedUnionVariants.get(p), new Set())
  )
    return;
  let m = e ? t.emitExpression(e) : "$v",
    f = t.taggedUnionParameters.get(p);
  if (f.length === 0) return `match<${p}>(${m})`;
  if (t.importedTaggedUnionNames.has(p)) {
    let E = f.map(() => "any").join(", "),
      k = f.map((T, y) => `$funkscriptType${y}`),
      S = k.map((T) => `infer ${T}`).join(", "),
      $ = `$funkscriptInput extends ${p}<${S}> ? ${p}<${k.join(", ")}> : never`;
    return `match((<$funkscriptInput extends ${p}<${E}>>($value: $funkscriptInput): ${$} => $value as unknown as ${$})(${m}))`;
  }
  let h = t.emitTypeParameters(f, !0),
    g = f.map((E) => E.name.name).join(", ");
  return `match((${h}($value: ${p}<${g}>): ${p}<${g}> => $value)(${m}))`;
}
function en(t, e, n, i) {
  let r = e.kind === "CallExpression" ? e.callee : e;
  if (e.kind === "CallExpression" && r.kind === "Identifier") {
    let o = t.importedTaggedFactories.get(r.name);
    if (
      o &&
      n.has(o) &&
      !i.has(r.name) &&
      !t.bindings.has(r.name) &&
      !t.localBindingScopes.some((a) => a.has(r.name)) &&
      !t.parameterScopes.some((a) => a.has(r.name))
    )
      return !0;
  }
  if (
    (r.kind === "Identifier" || r.kind === "UpperIdentifier") &&
    n.has(r.name) &&
    !i.has(r.name)
  )
    return (
      !t.bindings.has(r.name) &&
      !t.localBindingScopes.some((o) => o.has(r.name)) &&
      !t.parameterScopes.some((o) => o.has(r.name))
    );
  if (
    e.kind === "CallExpression" &&
    r.kind === "Identifier" &&
    !i.has(r.name)
  ) {
    let o = Ai(t, r.name);
    if (o && !o.isMut && o.init.kind === "FunctionExpression") {
      let a = o.init,
        c = new Set([
          ...i,
          r.name,
          ...a.params.flatMap((u) => t.collectBindingNames(u.name)),
        ]),
        p = a.body.kind === "BlockStatement" ? a.body.finalExpression : a.body;
      if (!p) return !1;
      a.body.kind === "BlockStatement" &&
        t.localBindingScopes.push(Je(a.body.statements));
      try {
        return en(t, p, n, c);
      } finally {
        a.body.kind === "BlockStatement" && t.localBindingScopes.pop();
      }
    }
  }
  if (e.kind !== "Identifier" || i.has(e.name)) return !1;
  let s = Ai(t, e.name);
  return !!s && !s.isMut && en(t, s.init, n, new Set([...i, e.name]));
}
function Ai(t, e) {
  let n;
  for (
    let i = t.localBindingScopes.length - 1;
    i >= 0 && ((n = t.localBindingScopes[i].get(e)), !n);
    i--
  );
  if (!(!n && t.parameterScopes.some((i) => i.has(e))))
    return n ?? t.bindings.get(e);
}
function vi() {
  return !1;
}
var Ci = { StringLike: 0 };
function Zr(t) {
  let e = [],
    n = 0,
    i = t.length,
    r = [];
  for (; n < i;) {
    let s = t[n],
      o = r[r.length - 1];
    if (o && o.type === "template") {
      if (s === "\\") {
        n += 2;
        continue;
      }
      if (s === "`") {
        (e.push([o.start, n + 1]), r.pop(), (n += 1));
        continue;
      }
      if (s === "$" && t[n + 1] === "{") {
        (e.push([o.start, n + 2]),
          r.push({ type: "brace", braceDepth: 1 }),
          (n += 2));
        continue;
      }
      n += 1;
      continue;
    }
    if (s === "/" && t[n + 1] === "/") {
      for (
        n += 2;
        n < i &&
        t[n] !==
          `
`;
      )
        n += 1;
      continue;
    }
    if (s === "/" && t[n + 1] === "*") {
      let a = n;
      for (n += 2; n < i && !(t[n] === "*" && t[n + 1] === "/");) n += 1;
      ((n = Math.min(i, n + 2)), e.push([a, n]));
      continue;
    }
    if (s === "'" || s === '"') {
      let a = s,
        c = n;
      for (n += 1; n < i;) {
        if (t[n] === "\\") {
          n += 2;
          continue;
        }
        if (t[n] === a) {
          n += 1;
          break;
        }
        n += 1;
      }
      e.push([c, n]);
      continue;
    }
    if (s === "`") {
      (r.push({ type: "template", start: n }), (n += 1));
      continue;
    }
    if (o && o.type === "brace") {
      if (s === "{") o.braceDepth += 1;
      else if (s === "}" && ((o.braceDepth -= 1), o.braceDepth === 0)) {
        r.pop();
        let a = r[r.length - 1];
        a && a.type === "template" && (a.start = n);
      }
    }
    n += 1;
  }
  return e;
}
function C(t, e) {
  if (
    !t.includes(`
`)
  )
    return t;
  let n = Zr(t),
    i = " ".repeat(e);
  return t.replace(/\n/g, (r, s) =>
    n.some(([o, a]) => s >= o && s < a) ? r : r + i,
  );
}
var wi = "$funkscriptRecordContract";
function Di(t, e) {
  let n = (i) =>
    i.kind === "FunctionTypeNode" ||
    i.kind === "EffectTypeNode" ||
    i.kind === "QualifiedTypeReferenceNode" ||
    i.kind === "TypeQueryNode" ||
    i.kind === "IndexedAccessTypeNode"
      ? !0
      : i.kind === "ParenthesizedTypeNode"
        ? n(i.typeNode)
        : i.kind === "RecordTypeNode"
          ? i.fields.some((r) => n(r.typeAnnotation))
          : i.kind === "ArrayTypeNode"
            ? n(i.elementType)
            : i.kind === "UnionTypeNode" || i.kind === "IntersectionTypeNode"
              ? i.types.some(n)
              : i.kind === "TypeReferenceNode"
                ? e?.has(i.name.name)
                  ? !0
                  : (i.typeArgs?.some(n) ?? !1)
                : !1;
  return t.fields.some((i) => n(i.typeAnnotation));
}
function at(t) {
  return {
    kind: "RecordTypeNode",
    fields: t.fields.map((e) => ({
      kind: "RecordTypeField",
      name: e.name,
      typeAnnotation: e.typeAnnotation,
      defaultValue: e.defaultValue,
      span: e.span,
    })),
    span: t.span,
  };
}
function Oi() {
  throw new Error(
    "AssemblyScript blocks ('as { ... }') are not supported in the browser playground.",
  );
}
function tn(t) {
  return t.replace(/^(('|"))((?:\.\.?\/).*?)\.(?:funx?|tsx?)\2$/, "$1$3.js$2");
}
function ot(t, e = tn(t.source.raw), n = !1) {
  if (t.isSideEffect) return `import ${e};`;
  if (
    n &&
    (e === '"effect"' || e === "'effect'") &&
    !t.namespaceBinding &&
    !t.defaultBinding
  ) {
    let r = [],
      s = [],
      o = new Set([
        "pipe",
        "flow",
        "identity",
        "absurd",
        "dual",
        "constant",
        "constVoid",
        "constTrue",
        "constFalse",
        "constNull",
        "constUndefined",
      ]);
    for (let a of t.specifiers) {
      let c = a.imported.name,
        p = a.local.name,
        u = t.isTypeOnly || a.isTypeOnly,
        d = u ? "type " : "";
      if (o.has(c)) {
        let l = c === p ? c : `${c} as ${p}`;
        s.push(`${d}${l}`);
      } else if (u) {
        let l = c === p ? c : `${c} as ${p}`;
        r.push(`import type { ${l} } from "effect/${c}";`);
      } else r.push(`import * as ${p} from "effect/${c}";`);
    }
    if (
      (s.length > 0 &&
        r.push(`import { ${s.join(", ")} } from "effect/Function";`),
      r.length > 0)
    )
      return r.join(`
`);
  }
  let i = [];
  if ((t.defaultBinding && i.push(t.defaultBinding.name), t.namespaceBinding))
    i.push(`* as ${t.namespaceBinding.name}`);
  else if (!t.defaultBinding || t.specifiers.length > 0) {
    let r = t.specifiers
      .map(
        (s) =>
          `${s.isTypeOnly ? "type " : ""}${s.imported.name}${s.imported.name === s.local.name ? "" : ` as ${s.local.name}`}`,
      )
      .join(", ");
    i.push(r ? `{ ${r} }` : "{}");
  }
  return `import ${t.isTypeOnly ? "type " : ""}${i.join(", ")} from ${e};`;
}
function pt(t, e = tn(t.source.raw)) {
  let n = t.specifiers
    .map(
      (i) =>
        `${i.isTypeOnly ? "type " : ""}${i.imported.name}${i.imported.name === i.local.name ? "" : ` as ${i.local.name}`}`,
    )
    .join(", ");
  return `export ${t.isTypeOnly ? "type " : ""}{ ${n} } from ${e};`;
}
function ct(t) {
  if (!t) return !1;
  if (t.kind === "TypeReferenceNode") {
    let e = t.name.name.toLowerCase();
    return (
      e === "number" ||
      e === "string" ||
      e === "boolean" ||
      e === "int" ||
      e === "float"
    );
  }
  return !1;
}
function ee(t) {
  return t.kind === "Identifier" || t.kind === "UpperIdentifier"
    ? [t.name]
    : t.kind === "VariablePattern"
      ? [t.name.name]
      : t.kind === "RestPattern"
        ? ee(t.argument)
        : t.kind === "RecordPattern"
          ? t.fields.flatMap((e) => (e.pattern ? ee(e.pattern) : [e.key.name]))
          : t.kind === "ArrayPattern"
            ? t.elements.flatMap((e) => ee(e))
            : [];
}
function q(t, e) {
  switch (t.kind) {
    case "TypeReferenceNode":
      return e.has(t.name.name) || (t.typeArgs?.some((n) => q(n, e)) ?? !1);
    case "QualifiedTypeReferenceNode":
      return (
        t.parts.some((n) => e.has(n.name)) ||
        (t.typeArgs?.some((n) => q(n, e)) ?? !1)
      );
    case "FunctionTypeNode":
      return (
        (t.typeParams?.some(
          (n) => e.has(n.name.name) || !!(n.constraint && q(n.constraint, e)),
        ) ??
          !1) ||
        t.params.some(
          (n) => n.typeAnnotation !== void 0 && q(n.typeAnnotation, e),
        ) ||
        q(t.returnType, e)
      );
    case "EffectTypeNode":
      return [t.success, t.error, t.requirements].some(
        (n) => n !== void 0 && q(n, e),
      );
    case "RecordTypeNode":
      return t.fields.some((n) => q(n.typeAnnotation, e));
    case "ArrayTypeNode":
      return q(t.elementType, e);
    case "UnionTypeNode":
    case "IntersectionTypeNode":
      return t.types.some((n) => q(n, e));
    case "ParenthesizedTypeNode":
      return q(t.typeNode, e);
    case "IndexedAccessTypeNode":
      return q(t.objectType, e) || q(t.indexType, e);
    case "LiteralTypeNode":
    case "TsEscapeTypeNode":
    case "TypeQueryNode":
      return !1;
  }
}
function X(t, e) {
  switch (t.kind) {
    case "TypeReferenceNode":
      return t.typeArgs?.length
        ? { ...t, typeArgs: t.typeArgs.map((n) => X(n, e)) }
        : (e.get(t.name.name) ?? t);
    case "QualifiedTypeReferenceNode":
      return t.typeArgs?.length
        ? { ...t, typeArgs: t.typeArgs.map((n) => X(n, e)) }
        : t;
    case "FunctionTypeNode":
      return {
        ...t,
        params: t.params.map((n) =>
          n.typeAnnotation
            ? { ...n, typeAnnotation: X(n.typeAnnotation, e) }
            : n,
        ),
        returnType: X(t.returnType, e),
      };
    case "EffectTypeNode":
      return {
        ...t,
        success: X(t.success, e),
        error: t.error ? X(t.error, e) : void 0,
        requirements: t.requirements ? X(t.requirements, e) : void 0,
      };
    case "RecordTypeNode":
      return {
        ...t,
        fields: t.fields.map((n) => ({
          ...n,
          typeAnnotation: X(n.typeAnnotation, e),
        })),
      };
    case "ArrayTypeNode":
      return { ...t, elementType: X(t.elementType, e) };
    case "UnionTypeNode":
    case "IntersectionTypeNode":
      return { ...t, types: t.types.map((n) => X(n, e)) };
    case "ParenthesizedTypeNode":
      return { ...t, typeNode: X(t.typeNode, e) };
    case "IndexedAccessTypeNode": {
      let n = X(t.objectType, e),
        i = X(t.indexType, e),
        r = Bi(n),
        s = Bi(i);
      if (r.kind === "RecordTypeNode" && s.kind === "LiteralTypeNode") {
        let o = r.fields.find(({ name: a }) => a.name === s.value);
        if (o) return o.typeAnnotation;
      }
      return { ...t, objectType: n, indexType: i };
    }
    default:
      return t;
  }
}
function Bi(t) {
  for (; t.kind === "ParenthesizedTypeNode";) t = t.typeNode;
  return t;
}
function es(t, e, n) {
  return t.emitSchemaTypeField(X(e, n), {
    onUnsupported(i) {
      throw new Me(
        `'${t.emitTypeNode(i)}' is not a runtime schema-backed type for this generic error field.`,
        e.span,
      );
    },
  });
}
function nn(t, e, n) {
  t.addEffectImport("Schema");
  let i = e.id.name,
    r = n ? "export " : "";
  if (e.typeParams?.length) {
    let p = `${i}$Class`,
      u = `${i}$YieldableError`,
      d = new Map();
    for (let y of e.typeParams) {
      if (!y.constraint)
        throw new Me(
          `Generic error '${i}' has unconstrained type parameter '${y.name.name}'.`,
          y.span,
        );
      d.set(y.name.name, y.constraint);
    }
    let l = new Set(d.keys()),
      m = [...l].join(", "),
      f = t.emitTypeParameters(e.typeParams),
      h = t.emitTypeParameters(e.typeParams, !0),
      g = e.fields
        .map(
          (y) => `readonly ${y.name.name}: ${t.emitTypeNode(y.typeAnnotation)}`,
        )
        .join("; "),
      E = e.fields.map((y) => {
        let w = q(y.typeAnnotation, l)
          ? es(t, y.typeAnnotation, d)
          : t.emitSchemaTypeField(y.typeAnnotation);
        return `  ${y.name.name}: ${w}`;
      }).join(`,
`),
      k = e.fields.map(
        (y) =>
          `  readonly ${y.name.name}: ${t.emitTypeNode(y.typeAnnotation)};`,
      ).join(`
`),
      S = E
        ? `{
${E}
}`
        : "{}",
      $ = k
        ? `{
  readonly _tag: "${i}";
${k}
}`
        : `{ readonly _tag: "${i}" }`,
      T = g ? `{ ${g} }` : "{}";
    return `${r}class ${p} extends Schema.TaggedError<${p}>()("${i}", ${S}) {}
type ${u} = import("effect/Cause").YieldableError;
${r}interface ${i}${f} extends ${u} ${$}
${r}const ${i} = ${h}(args: ${T}): ${i}<${m}> => new ${p}(args) as unknown as ${i}<${m}>;`;
  }
  let s = e.fields.map(
      (p) => `  ${p.name.name}: ${t.emitSchemaTypeField(p.typeAnnotation)}`,
    ).join(`,
`),
    o = `${i}$Class`,
    a = `${i}$Args`,
    c = s
      ? `{
${s}
}`
      : "{}";
  return `${r}class ${o} extends Schema.TaggedError<${o}>()("${i}", ${c}) {}
${r}type ${i} = InstanceType<typeof ${o}>;
type ${a} = ConstructorParameters<typeof ${o}>[0];
${r}const ${i} = function (args: ${a}): ${i} {
  return new ${o}(args);
} as {
  (args: ${a}): ${i};
  new (args: ${a}): ${i};
};`;
}
function rn(t, e, n) {
  (t.addEffectImport("Context"), t.addEffectImport("Effect"));
  let i = e.id.name,
    r = n ? "export " : "",
    s = e.customTag ? e.customTag.raw : `"app/${i}"`,
    o = e.members.map(
      (c) => `  readonly ${c.name.name}: ${t.emitTypeNode(c.typeAnnotation)};`,
    ).join(`
`);
  if (e.typeParams?.length) {
    let c = t.emitTypeParameters(e.typeParams),
      p = `${i}$Shape`,
      u = `${i}$Class`,
      d = `<${e.typeParams.map(() => "any").join(", ")}>`,
      l = o
        ? `{
${o}
}`
        : "{}";
    return `${r}interface ${p}${c} ${l}
${r}class ${u}${c} extends Context.Service<${u}${d}, ${p}${d}>()(${s}) {}
${r}const ${i} = ${u};
${r}namespace ${i} {
  export type Service = ${p}${d};
}
${r}type ${i}${c} = ${p}${c};`;
  }
  let a = o
    ? `{
${o}
}`
    : "{}";
  return `${r}class ${i} extends Context.Service<${i}, ${a}>()(${s}) {}`;
}
var ce = 0;
function ue(t, e) {
  let n = new Map();
  for (let i of t.fields) {
    let r;
    i.typeAnnotation?.kind === "RecordTypeNode"
      ? (r = i.typeAnnotation)
      : i.typeAnnotation?.kind === "TypeReferenceNode" &&
        e &&
        (r = e(i.typeAnnotation.name.name));
    let s = r ? ue(r, e) : void 0;
    n.set(i.name.name, { optional: !!i.optional, fields: s });
  }
  return n;
}
function J(t, e) {
  if (!e) return !1;
  for (let n of t.fields) {
    if (n.isRest) continue;
    let i = e.get(n.key.name);
    if (
      i?.optional ||
      (n.pattern?.kind === "RecordPattern" &&
        i?.fields &&
        J(n.pattern, i.fields))
    )
      return !0;
  }
  return !1;
}
function Ae(t) {
  let {
      pat: e,
      basePath: n,
      fieldsMap: i,
      emitBindingTarget: r,
      addEffectImport: s,
      exp: o = "",
      keyword: a = "const",
      indent: c = "",
      onRecordBinding: p,
    } = t,
    u = [],
    d = (f, h) => {
      s("Option");
      for (let g = 0; g < f.elements.length; g++) {
        let E = f.elements[g];
        if (E.kind === "WildcardPattern" || E.kind === "LiteralPattern")
          continue;
        if (E.kind === "RestPattern") {
          let S = r(E.argument);
          S &&
            u.push(
              `${c}${o}${a} ${S} = Option.map(${h}, ($v) => $v.slice(${g}));`,
            );
          continue;
        }
        let k = `Option.flatMap(${h}, ($v) => Option.fromNullishOr($v[${g}]))`;
        if (E.kind === "RecordPattern") {
          let S = `$funkscriptOpt${ce++}`;
          (u.push(`${c}const ${S} = ${k};`), l(E, S, void 0));
        } else if (E.kind === "ArrayPattern") {
          let S = `$funkscriptOpt${ce++}`;
          (u.push(`${c}const ${S} = ${k};`), d(E, S));
        } else {
          let S = r(E);
          S && u.push(`${c}${o}${a} ${S} = ${k};`);
        }
      }
    },
    l = (f, h, g) => {
      s("Option");
      let E = f.fields.find((k) => k.isRest);
      if (E) {
        let k = f.fields.filter((S) => !S.isRest);
        u.push(
          `${c}${o}${a} ${E.key.name} = Option.map(${h}, ({ ${k.map((S) => `${S.key.name}: _${S.key.name}`).join(", ")}, ...$funkscriptRest }) => $funkscriptRest);`,
        );
      }
      for (let k of f.fields) {
        if (
          k.isRest ||
          k.pattern?.kind === "WildcardPattern" ||
          k.pattern?.kind === "LiteralPattern"
        )
          continue;
        let S = g?.get(k.key.name),
          T =
            S?.optional === !0
              ? `Option.flatMap(${h}, ($v) => Option.fromNullishOr($v.${k.key.name}))`
              : `Option.map(${h}, ($v) => $v.${k.key.name})`;
        if (k.pattern?.kind === "RecordPattern") {
          let y = `$funkscriptOpt${ce++}`;
          (u.push(`${c}const ${y} = ${T};`), l(k.pattern, y, S?.fields));
        } else if (k.pattern?.kind === "ArrayPattern") {
          let y = `$funkscriptOpt${ce++}`;
          (u.push(`${c}const ${y} = ${T};`), d(k.pattern, y));
        } else {
          let y = k.pattern ? r(k.pattern) : k.key.name;
          y && u.push(`${c}${o}${a} ${y} = ${T};`);
        }
      }
    },
    m = (f, h, g) => {
      let E = f.fields.find((k) => k.isRest);
      if (E) {
        let k = f.fields.filter(($) => !$.isRest),
          S = `$funkscriptRest${ce++}`;
        (u.push(
          `${c}const { ${k.map(($) => `${$.key.name}: _${$.key.name}`).join(", ")}, ...${S} } = ${h};`,
        ),
          u.push(`${c}${o}${a} ${E.key.name} = ${S};`));
      }
      for (let k of f.fields) {
        if (
          k.isRest ||
          k.pattern?.kind === "WildcardPattern" ||
          k.pattern?.kind === "LiteralPattern"
        )
          continue;
        let S = g?.get(k.key.name),
          $ = S?.optional === !0,
          T = `${h}.${k.key.name}`;
        if (k.pattern?.kind === "RecordPattern")
          if ($) {
            let y = `$funkscriptOpt${ce++}`;
            (s("Option"),
              u.push(`${c}const ${y} = Option.fromNullishOr(${T});`),
              l(k.pattern, y, S?.fields));
          } else m(k.pattern, T, S?.fields);
        else if (k.pattern?.kind === "ArrayPattern")
          if ($) {
            let y = `$funkscriptOpt${ce++}`;
            (s("Option"),
              u.push(`${c}const ${y} = Option.fromNullishOr(${T});`),
              d(k.pattern, y));
          } else {
            let y = r(k.pattern);
            y && u.push(`${c}${o}${a} ${y} = ${T};`);
          }
        else {
          let y = k.pattern ? r(k.pattern) : k.key.name;
          if (!y) continue;
          $
            ? (s("Option"),
              u.push(`${c}${o}${a} ${y} = Option.fromNullishOr(${T});`))
            : (u.push(`${c}${o}${a} ${y} = ${T};`),
              S?.fields && p?.(y, S.fields));
        }
      }
    };
  return (m(e, n, i), u);
}
function Fi(t, e) {
  let n = t.getRecordTypeNode?.(e) ?? t.recordContracts.get(e);
  return n?.kind === "RecordTypeNode" ? n : void 0;
}
function de(t, e) {
  let n = e;
  n?.kind === "TypeReferenceNode" && (n = Fi(t, n.name.name));
  let i = n?.kind === "RecordTypeNode" ? n : void 0,
    r = i ? ue(i, (s) => Fi(t, s)) : void 0;
  return { recordType: i, fields: r };
}
function Li(t, e, n) {
  return e.kind === "TypeReferenceNode" && t.recordContracts.has(e.name.name)
    ? `${e.name.name}DecodeChecked(${n})`
    : `Schema.decodeUnknownSync(${t.emitSchemaTypeField(e)})(${n})`;
}
function ts(t, e) {
  if (e.typeAnnotation) {
    let n = de(t, e.typeAnnotation);
    if (n.fields) return n.fields;
  }
  if (e.init.kind === "Identifier") {
    let n = t.recordFields(e.init.name);
    if (n) return n;
    let i = de(t, t.getTypeNodeForExpression?.(e.init));
    if (i.fields) return i.fields;
  }
  if (e.init.kind === "MemberExpression") {
    let n = t.recordField?.(e.init);
    if (n?.fields) return n.fields;
    let i = de(t, t.getTypeNodeForExpression?.(e.init));
    if (i.fields) return i.fields;
  }
  if (e.init.kind === "RecordExpression") return Mi(t, e);
}
function Mi(t, e) {
  if (!e.isMut) {
    if (e.typeAnnotation) {
      let n = de(t, e.typeAnnotation);
      if (n.fields) return n.fields;
    }
    if (e.init.kind === "Identifier") return t.recordFields(e.init.name);
    if (e.init.kind === "RecordExpression") {
      let n = new Map(),
        i = !1;
      for (let r of e.init.entries)
        if (r.kind === "SpreadEntry") {
          if (r.argument.kind === "Identifier") {
            let s = t.recordFields(r.argument.name);
            if (s)
              for (let [o, a] of s)
                (a.optional && (i = !0),
                  n.set(o, {
                    optional: a.optional,
                    defaultBinding: void 0,
                    fields: a.fields,
                  }));
          }
        } else if (r.kind === "FieldEntry" || r.kind === "ShorthandEntry") {
          let s = r.key.name;
          if (s) {
            let o =
              r.kind === "FieldEntry"
                ? t.isOptionalValue(r.value)
                : t.isOptionalValue(r.key);
            (o && (i = !0),
              n.set(s, {
                optional: o,
                defaultBinding: void 0,
                fields: void 0,
              }));
          }
        }
      if (i) return n;
    }
  }
}
function sn(t, e, n = !1) {
  let i = t.parameterScopes.at(-1),
    r =
      e.id.kind === "Identifier" || e.id.kind === "UpperIdentifier"
        ? e.id.name
        : void 0;
  if (r) {
    i && i.set(r, t.isOptionalValue(e.init));
    let E = Mi(t, e);
    t.recordScopes.at(-1)?.set(r, E);
    let k = e.typeAnnotation ? void 0 : t.getTypeNodeForExpression?.(e.init),
      S = k?.kind === "TypeReferenceNode" && k.name.name === "JSNullish",
      $ =
        k?.kind === "FunctionTypeNode" &&
        k.returnType.kind === "TypeReferenceNode" &&
        k.returnType.name.name === "JSNullish";
    (t.variableTypeScopes
      .at(-1)
      ?.set(r, e.typeAnnotation ?? (S || $ ? k : void 0)),
      ct(e.typeAnnotation) || t.isPrimitive(e.init)
        ? t.primitiveIdentifiers.add(r)
        : t.primitiveIdentifiers.delete(r));
  }
  let s = e.id.kind === "RecordPattern" ? ts(t, e) : void 0;
  if (e.id.kind === "RecordPattern" && s)
    for (let E of e.id.fields) {
      if (E.isRest) continue;
      let k =
          E.pattern?.kind === "VariablePattern"
            ? E.pattern.name.name
            : E.key.name,
        S = s.get(E.key.name),
        $ = !!S?.optional;
      (i && i.set(k, $), S?.fields && t.recordScopes.at(-1)?.set(k, S.fields));
    }
  let o = ee(e.id),
    a = n && o.length > 0 ? "export " : "",
    c = e.isMut ? "let" : "const",
    p = e.typeAnnotation ? `: ${t.emitTypeNode(e.typeAnnotation)}` : "";
  if (e.id.kind === "RecordPattern" && s && J(e.id, s)) {
    t.addEffectImport("Option");
    let E = ee(e.id),
      k =
        e.init.kind === "Identifier" &&
        !E.includes(e.init.name) &&
        !e.typeAnnotation &&
        !e.isJs,
      S = "",
      $ = "",
      T = e.isJs
        ? `Effect.runPromise(${t.emitExpression(e.init)})`
        : t.emitExpression(e.init);
    k
      ? (S = e.init.name)
      : ((S = `$funkscriptDestructure${ce++}`),
        ($ = `const ${S}${p} = ${T};
`));
    let y = Ae({
      pat: e.id,
      basePath: S,
      fieldsMap: s,
      emitBindingTarget: (w) => t.emitBindingTarget(w),
      addEffectImport: (w) => t.addEffectImport(w),
      exp: a,
      keyword: c,
    });
    return `${$}${y.join(`
`)}`;
  }
  let u = t.emitBindingTarget(e.id);
  if (e.isJs) {
    if ((t.addEffectImport("Effect"), e.init.kind === "FunctionExpression")) {
      let E = e.init,
        k = E.params.flatMap((P, v) => {
          if (P.name.kind === "Identifier") {
            if (!P.typeAnnotation) return [];
            let I = P.name.name;
            return [`  ${I} = ${Li(t, P.typeAnnotation, I)};`];
          }
          if (P.name.kind === "RecordPattern") {
            let I = `$funkscriptParam${v}`;
            if (!P.typeAnnotation)
              return [`  const ${t.emitBindingTarget(P.name)} = ${I};`];
            let M = P.typeAnnotation,
              _ = `$funkscriptDecoded${v}`,
              K = `  const ${_} = ${Li(t, M, I)};`,
              { fields: H } = de(t, M);
            return J(P.name, H)
              ? [K]
              : [K, `  const ${t.emitBindingTarget(P.name)} = ${_};`];
          }
          return [];
        }).join(`
`),
        S = E.params.flatMap((P, v) => {
          if (P.name.kind === "RecordPattern") {
            let { fields: I } = de(t, P.typeAnnotation);
            if (J(P.name, I)) {
              t.addEffectImport("Option");
              let M = P.typeAnnotation
                ? `$funkscriptDecoded${v}`
                : `$funkscriptParam${v}`;
              return Ae({
                pat: P.name,
                basePath: M,
                fieldsMap: I,
                emitBindingTarget: (_) => t.emitBindingTarget(_),
                addEffectImport: (_) => t.addEffectImport(_),
                indent: "  ",
              });
            }
          }
          return [];
        });
      (k || S.length > 0) && t.addEffectImport("Schema");
      let $ = new Set(t.primitiveIdentifiers);
      for (let P of E.params) {
        let v = ct(P.typeAnnotation);
        for (let I of ee(P.name))
          v ? t.primitiveIdentifiers.add(I) : t.primitiveIdentifiers.delete(I);
      }
      let T = E.params
          .map((P, v) => {
            let I = P.isRest ? "..." : "",
              M = t.emitBindingTarget(P.name);
            P.name.kind === "RecordPattern" && (M = `$funkscriptParam${v}`);
            let _ = P.typeAnnotation
                ? `: ${t.emitTypeNode(P.typeAnnotation)}`
                : "",
              K = P.defaultValue
                ? ` = ${t.emitExpression(P.defaultValue)}`
                : "";
            return `${I}${M}${_}${K}`;
          })
          .join(", "),
        y = [],
        w = [],
        F = [],
        B = new Map();
      for (let P = 0; P < E.params.length; P++) {
        let v = E.params[P];
        if (v.name.kind === "Identifier") {
          let I = v.name.name;
          if ((y.push([I, !1]), v.typeAnnotation?.kind === "RecordTypeNode")) {
            let M = new Map();
            (v.typeAnnotation.fields.forEach((_, K) => {
              let H = _.defaultValue ? `$funkscriptField${P}_${K}` : void 0;
              if (_.defaultValue) {
                let $e = `$funkscriptFieldRaw${P}_${K}`;
                (F.push(`  const ${$e} = ${I}.${_.name.name};`),
                  F.push(
                    `  const ${H} = ${$e} === undefined ? ${t.emitExpression(_.defaultValue)} : ${$e};`,
                  ));
              }
              let De =
                _.typeAnnotation?.kind === "RecordTypeNode"
                  ? ue(_.typeAnnotation)
                  : void 0;
              M.set(_.name.name, {
                optional: !!_.optional,
                defaultBinding: H,
                fields: De,
              });
            }),
              B.set(v.name.name, M));
          } else if (
            v.typeAnnotation?.kind === "TypeReferenceNode" &&
            t.recordContracts.has(v.typeAnnotation.name.name)
          ) {
            let M = t.recordContracts.get(v.typeAnnotation.name.name);
            M?.kind === "RecordTypeNode" && B.set(v.name.name, ue(M));
          }
        } else if (v.name.kind === "RecordPattern") {
          let { recordType: I, fields: M } = de(t, v.typeAnnotation);
          if (J(v.name, M)) {
            let _ = (K, H, De, $e = !1) => {
              for (let V of K.fields) {
                if (V.isRest) {
                  (y.push([V.key.name, $e]), w.push([V.key.name, void 0]));
                  continue;
                }
                let He = H?.get(V.key.name),
                  qe = $e || He?.optional === !0,
                  Oe =
                    De?.kind === "RecordTypeNode"
                      ? De.fields.find((re) => re.name.name === V.key.name)
                          ?.typeAnnotation
                      : void 0;
                if (V.pattern?.kind === "RecordPattern") {
                  let re = de(t, Oe).recordType;
                  _(V.pattern, He?.fields, re, qe);
                } else if (V.pattern?.kind === "ArrayPattern") {
                  let re =
                    Oe?.kind === "ArrayTypeNode" ? Oe.elementType : void 0;
                  for (let ur of V.pattern.elements)
                    for (let wn of ee(ur)) (y.push([wn, qe]), w.push([wn, re]));
                } else {
                  let re = V.pattern
                    ? V.pattern.kind === "VariablePattern"
                      ? V.pattern.name.name
                      : t.emitBindingTarget(V.pattern)
                    : V.key.name;
                  (y.push([re, qe]),
                    !qe && He?.fields && B.set(re, He.fields),
                    Oe && w.push([re, Oe]));
                }
              }
            };
            _(v.name, M, I);
            continue;
          }
        }
        for (let I of ee(v.name)) w.push([I, v.typeAnnotation]);
      }
      (t.parameterScopes.push(new Map(y)),
        t.variableTypeScopes.push(new Map(w)),
        t.recordScopes.push(B));
      let x = [k, ...F, ...S].filter(Boolean).join(`
`),
        A = x
          ? `${x}
`
          : "";
      try {
        if (E.body.kind === "BlockStatement") {
          let P = E.body.finalExpression
            ? t.emitExpression(E.body.finalExpression)
            : "undefined";
          if (E.body.statements.length === 0)
            return `${a}${c} ${u} = async (${T}) => {
${A}  return Effect.runPromise(${P});
};`;
          let v = E.body.statements.map((I) => "    " + t.emitStatement(I))
            .join(`
`);
          return `${a}${c} ${u} = async (${T}) => {
${A}  return Effect.runPromise(Effect.gen(function* () {
${v}
    return ${P};
  }));
};`;
        }
        return `${a}${c} ${u} = async (${T}) => {
${A}  return Effect.runPromise(${t.emitExpression(E.body)});
};`;
      } finally {
        ((t.primitiveIdentifiers = $),
          t.recordScopes.pop(),
          t.parameterScopes.pop(),
          t.variableTypeScopes.pop());
      }
    }
    return `${a}${c} ${u}${p} = Effect.runPromise(${t.emitExpression(e.init)});`;
  }
  let d =
      e.id.kind === "Identifier" || e.id.kind === "UpperIdentifier"
        ? e.id.name
        : void 0,
    l = e.init.kind === "FunctionExpression" ? e.init.body : void 0,
    m = l?.kind === "BlockStatement" ? l.finalExpression : l,
    f =
      m?.kind === "CallExpression" &&
      m.callee.kind === "MemberExpression" &&
      m.callee.object.kind === "UpperIdentifier" &&
      m.callee.object.name === "Effect",
    h =
      d !== void 0 &&
      e.init.kind === "FunctionExpression" &&
      (e.init.returnType?.kind === "EffectTypeNode" ||
        e.init.body.kind === "EffectBlockExpression" ||
        (e.init.body.kind === "BlockStatement" &&
          e.init.body.finalExpression?.kind === "EffectBlockExpression") ||
        f),
    g;
  return (
    h && e.init.kind === "FunctionExpression" && d
      ? (t.addEffectImport("Effect"),
        (g = t.emitNamedEffectFunction(e.init, d)))
      : (g = t.emitExpression(e.init)),
    `${a}${c} ${u}${p} = ${g};`
  );
}
function an(t, e, n = !1) {
  switch (e.kind) {
    case "ImportDeclaration":
      return ot(
        e,
        t.preserveFunImports ? e.source.raw : void 0,
        t.modularEffectImports,
      );
    case "ExportFromDeclaration":
      return pt(e, t.preserveFunImports ? e.source.raw : void 0);
    case "ExportDeclaration":
      return an(t, e.declaration, !0);
    case "ExportDefaultDeclaration":
      return `export default ${t.emitExpression(e.expression)};`;
    case "SchemaDeclaration":
      return t.emitSchemaDeclaration(e, n);
    case "ErrorDeclaration":
      return nn(t, e, n);
    case "ServiceDeclaration":
      return rn(t, e, n);
    case "BindingDeclaration":
      return sn(t, e, n);
    case "WhenStatement":
      return t.emitWhenStatement(e);
    case "TsEscapeDeclaration":
      return (
        e.code +
        `
`
      );
    case "AsDeclaration":
      return (t.addEffectImport("Effect"), t.addEffectImport("Scope"), Oi(e));
  }
}
function We(t) {
  switch (t.kind) {
    case "Identifier":
    case "UpperIdentifier":
      return t.name;
    case "MemberExpression":
      return `${We(t.object)}.${t.property.name}`;
    default:
      return "";
  }
}
function dt(t, e) {
  if (e.kind === "JSXSpreadAttribute")
    return `{...${t.emitExpression(e.argument)}}`;
  let n = e.name.name;
  if (e.value === void 0) return n;
  if (e.value.kind === "StringLiteral") {
    if (e.value.parts.every((r) => r.kind === "StringRawPart")) {
      let r = e.value.parts
        .map((s) => ("value" in s ? String(s.value) : ""))
        .join("");
      return `${n}=${JSON.stringify(r)}`;
    }
    return `${n}={${t.emitStringLiteral(e.value)}}`;
  }
  if (e.value.kind === "JSXExpressionContainer") {
    let i = e.value.expression,
      r = t.emitExpression(i);
    return t.options.forwardNullProperties?.has(i.span.start.offset)
      ? (t.addEffectImport("Option"), `${n}={Option.getOrNull(${r})}`)
      : t.options.forwardOptionalProperties?.has(i.span.start.offset)
        ? (t.addEffectImport("Option"),
          `{...((__value: import("effect").Option.Option<any>) => Option.isSome(__value) ? { [${JSON.stringify(n)}]: __value.value } : {})(${r})}`)
        : `${n}={${t.options.markCallArguments ? `__funkscriptCallArgument(${i.span.start.offset}, ${r})` : r}}`;
  }
  return `${n}={${t.emitExpression(e.value)}}`;
}
function on(t, e) {
  return `{${t.emitExpression(e.expression)}}`;
}
function pn(t) {
  return t.value.replace(/[>}]/g, (e) => (e === ">" ? '{">"}' : '{"}"}'));
}
function cn(t, e) {
  switch (e.kind) {
    case "JSXText":
      return pn(e);
    case "JSXExpressionContainer":
      return on(t, e);
    case "JSXElement":
      return dn(t, e);
    case "JSXSelfClosingElement":
      return un(t, e);
  }
}
function dn(t, e) {
  let n = We(e.openingElement.name),
    i = e.openingElement.attributes.map((c) => dt(t, c)).join(" "),
    r = i.length > 0 ? ` ${i}` : "",
    s = n === "" ? "<>" : `<${n}${r}>`,
    o = n === "" ? "</>" : `</${n}>`,
    a = e.children.map((c) => cn(t, c)).join("");
  return `${s}${a}${o}`;
}
function un(t, e) {
  let n = We(e.name),
    i = e.attributes.map((s) => dt(t, s)).join(" "),
    r = i.length > 0 ? ` ${i}` : "";
  return n === "" ? `<${r} />` : `<${n}${r} />`;
}
var Ui = new Set([
  "Error",
  "TypeError",
  "RangeError",
  "SyntaxError",
  "ReferenceError",
  "URIError",
  "EvalError",
]);
function ji(t, e) {
  return e.kind === "LiteralPattern"
    ? e.literal.kind === "BooleanLiteral" && e.literal.rawExpr
      ? t.emitExpression(e.literal.rawExpr)
      : e.literal.kind === "BooleanLiteral"
        ? e.literal.value
          ? "true"
          : "false"
        : e.literal.kind === "NumberLiteral"
          ? `${e.literal.value}`
          : t.emitStringLiteral(e.literal)
    : "true";
}
function _i(t) {
  return !(!t || t.kind === "VariablePattern" || t.kind === "WildcardPattern");
}
function te(t, e) {
  if (e.kind === "WildcardPattern") return "P._";
  if (e.kind === "LiteralPattern")
    return e.literal.kind === "BooleanLiteral"
      ? e.literal.value
        ? "true"
        : "false"
      : e.literal.kind === "NumberLiteral"
        ? `${e.literal.value}`
        : t.emitStringLiteral(e.literal);
  if (e.kind === "VariablePattern") return `P.select("${e.name.name}")`;
  if (e.kind === "ConstructorPattern") {
    if (Ui.has(e.constructorName.name)) {
      if (e.args.length === 0) return `P.instanceOf(${e.constructorName.name})`;
      if (e.args.length === 1)
        return `P.intersection(P.instanceOf(${e.constructorName.name}), { message: ${te(t, e.args[0])} })`;
    }
    if (e.args.length === 0) return `{ _tag: "${e.constructorName.name}" }`;
    if (e.constructorName.name === "Some" && e.args.length === 1) {
      let i = e.args[0];
      if (
        i.kind === "ArrayPattern" ||
        i.kind === "LiteralPattern" ||
        i.kind === "OrPattern" ||
        i.kind === "ConstructorPattern"
      )
        return `{ _tag: "Some", value: ${te(t, i)} }`;
      if (i.kind === "RecordPattern") {
        let r = i.fields.filter((s) => !s.isRest && _i(s.pattern));
        if (r.length > 0)
          return `{ _tag: "Some", value: { ${r.map((o) => `${o.key.name}: ${te(t, o.pattern)}`).join(", ")} } }`;
      }
    }
    let n = t.getVariantFields?.(e.constructorName.name);
    if (n && n.length === e.args.length) {
      let i = [];
      for (let r = 0; r < n.length; r++) {
        let s = e.args[r];
        _i(s) && i.push(`${n[r]}: ${te(t, s)}`);
      }
      if (i.length > 0)
        return `{ _tag: "${e.constructorName.name}", ${i.join(", ")} }`;
    }
    return `{ _tag: "${e.constructorName.name}" }`;
  }
  if (e.kind === "OrPattern")
    return `P.union(${e.patterns.map((i) => te(t, i)).join(", ")})`;
  if (e.kind === "RecordPattern")
    return `{ ${e.fields
      .filter((i) => !i.isRest)
      .map((i) =>
        !i.pattern || i.pattern.kind === "VariablePattern"
          ? `${i.key.name}: P._`
          : `${i.key.name}: ${te(t, i.pattern)}`,
      )
      .join(", ")} }`;
  if (e.kind === "ArrayPattern") {
    let n = [];
    for (let i of e.elements)
      i.kind === "RestPattern"
        ? n.push("...P.array()")
        : i.kind === "VariablePattern" || i.kind === "WildcardPattern"
          ? n.push("P._")
          : n.push(te(t, i));
    return `[${n.join(", ")}]`;
  }
  return "P._";
}
function le(t, e) {
  let n = [],
    i = e.fields.some((r) => r.isRest);
  for (let r of e.fields)
    if (!r.isRest)
      if (!r.pattern) n.push(r.key.name);
      else if (r.pattern.kind === "VariablePattern")
        n.push(`${r.key.name}: ${r.pattern.name.name}`);
      else if (r.pattern.kind === "RecordPattern") {
        let s = le(t, r.pattern);
        s.length > 0
          ? n.push(`${r.key.name}: { ${s.join(", ")} }`)
          : i && n.push(`${r.key.name}: _${r.key.name}`);
      } else
        r.pattern.kind === "ArrayPattern"
          ? n.push(`${r.key.name}: ${t.emitBindingTarget(r.pattern)}`)
          : i && n.push(`${r.key.name}: _${r.key.name}`);
  if (i) {
    let r = e.fields.find((s) => s.isRest);
    n.push(`...${r.key.name}`);
  }
  return n;
}
function ut(t, e, n, i) {
  if (J(e, n))
    return (
      t.addEffectImport?.("Option"),
      [
        "const { value: $funkscriptSomeInner } = $matched;",
        ...Ae({
          pat: e,
          basePath: "$funkscriptSomeInner",
          fieldsMap: n,
          emitBindingTarget: (c) => t.emitBindingTarget(c),
          addEffectImport: (c) => t.addEffectImport?.(c),
        }),
      ].join(`
    `)
    );
  let r = le(t, e);
  return r.length === 0
    ? ""
    : `const { value: { ${r.join(", ")} } } = $matched;`;
}
function j(t) {
  if (t.kind === "VariablePattern") return [t.name.name];
  if (t.kind === "ConstructorPattern") {
    let e = [];
    for (let n of t.args) e.push(...j(n));
    return e;
  }
  if (t.kind === "OrPattern")
    return t.patterns.length > 0 ? j(t.patterns[0]) : [];
  if (t.kind === "RecordPattern") {
    let e = [];
    for (let n of t.fields)
      n.pattern ? e.push(...j(n.pattern)) : e.push(n.key.name);
    return e;
  }
  if (t.kind === "ArrayPattern") {
    let e = [];
    for (let n of t.elements) e.push(...j(n));
    return e;
  }
  return t.kind === "RestPattern" ? j(t.argument) : [];
}
function z(t) {
  return t.kind === "WildcardPattern" ||
    t.kind === "LiteralPattern" ||
    t.kind === "VariablePattern"
    ? !0
    : t.kind === "RestPattern"
      ? z(t.argument)
      : t.kind === "ArrayPattern"
        ? t.elements.every((e) => z(e))
        : t.kind === "RecordPattern"
          ? t.fields.every((e) => e.isRest || !e.pattern || z(e.pattern))
          : !1;
}
function ne(t) {
  return t.kind === "VariablePattern"
    ? `VAR:${t.name.name}`
    : t.kind === "WildcardPattern" || t.kind === "LiteralPattern"
      ? "_"
      : t.kind === "RestPattern"
        ? `...${ne(t.argument)}`
        : t.kind === "ArrayPattern"
          ? `[${t.elements.map((e, n) => (j(e).length > 0 ? `${n}:${ne(e)}` : "_")).join(",")}]`
          : t.kind === "RecordPattern"
            ? `{${t.fields
                .filter(
                  (n) => n.isRest || !n.pattern || j(n.pattern).length > 0,
                )
                .map((n) =>
                  n.isRest
                    ? `...${n.key.name}`
                    : `${n.key.name}:${n.pattern ? ne(n.pattern) : `VAR:${n.key.name}`}`,
                )
                .sort()
                .join(",")}}`
            : t.kind === "ConstructorPattern"
              ? `${t.constructorName.name}(${t.args.map((e) => ne(e)).join(",")})`
              : t.kind === "OrPattern"
                ? `OR(${t.patterns.map((e) => ne(e)).join("|")})`
                : "_";
}
function lt(
  t,
  e,
  n,
  i = (() => {
    let r = 0;
    return () => `__match${r++}`;
  })(),
) {
  if (z(e)) {
    let a = le(t, e);
    return a.length > 0 ? [`const { ${a.join(", ")} } = ${n};`] : [];
  }
  let r = [],
    s = [],
    o = e.fields.some((a) => a.isRest);
  for (let a of e.fields)
    if (a.isRest) r.push(`...${a.key.name}`);
    else if (!a.pattern) r.push(a.key.name);
    else if (a.pattern.kind === "VariablePattern")
      r.push(`${a.key.name}: ${a.pattern.name.name}`);
    else if (z(a.pattern))
      if (a.pattern.kind === "RecordPattern") {
        let c = le(t, a.pattern);
        c.length > 0
          ? r.push(`${a.key.name}: { ${c.join(", ")} }`)
          : o && r.push(`${a.key.name}: _${a.key.name}`);
      } else if (a.pattern.kind === "ArrayPattern") {
        let c = t.emitBindingTarget(a.pattern);
        c && c !== "[]"
          ? r.push(`${a.key.name}: ${c}`)
          : o && r.push(`${a.key.name}: _${a.key.name}`);
      } else o && r.push(`${a.key.name}: _${a.key.name}`);
    else if (j(a.pattern).length > 0) {
      let c = i();
      (r.push(`${a.key.name}: ${c}`),
        s.push(...W(t, a.pattern, c, { nextTemp: i })));
    } else o && r.push(`${a.key.name}: _${a.key.name}`);
  return r.length > 0 ? [`const { ${r.join(", ")} } = ${n};`, ...s] : s;
}
function W(t, e, n, i) {
  let r = 0,
    s = i?.nextTemp ?? (() => `__match${r++}`),
    o = j(e);
  if (o.length === 0) return [];
  if (e.kind === "VariablePattern") return [`const ${e.name.name} = ${n};`];
  if (e.kind === "RestPattern") return W(t, e.argument, n, { nextTemp: s });
  if (e.kind === "RecordPattern") return lt(t, e, n, s);
  if (e.kind === "ArrayPattern") {
    let a = [];
    for (let c = 0; c < e.elements.length; c++) {
      let p = e.elements[c],
        u = `${n}[${c}]`;
      if (p.kind === "RestPattern") {
        if (p.argument.kind === "VariablePattern")
          a.push(`const ${p.argument.name.name} = ${n}.slice(${c});`);
        else if (j(p.argument).length > 0) {
          let d = s();
          (a.push(`const ${d} = ${n}.slice(${c});`),
            a.push(...W(t, p.argument, d, { nextTemp: s })));
        }
      } else j(p).length > 0 && a.push(...W(t, p, u, { nextTemp: s }));
    }
    return a;
  }
  if (e.kind === "OrPattern") {
    let a = e.patterns[0];
    if (!a) return [];
    let c = ne(a);
    if (e.patterns.every((l) => ne(l) === c))
      return W(t, a, n, { ...i, nextTemp: s });
    let u = Array.from(new Set(o)),
      d = e.patterns.map((l) => {
        let m = s(),
          h = [...W(t, l, m, { nextTemp: s }), `return { ${u.join(", ")} };`];
        return `.with(${te(t, l)}, (${m}) => {
      ${h.join(`
      `)}
    })`;
      }).join(`
    `);
    return [
      `const { ${u.join(", ")} } = match(${n})
    ${d}
    .otherwise(() => ({}));`,
    ];
  }
  if (e.kind === "ConstructorPattern") {
    if (Ui.has(e.constructorName.name))
      return [`const { ${o.join(", ")} } = ${n};`];
    if (e.constructorName.name === "Some" && e.args.length === 1) {
      let d = e.args[0],
        l = "";
      if (
        d.kind === "RecordPattern" &&
        n === "$matched" &&
        J(d, i?.payloadFields)
      )
        return [ut(t, d, i?.payloadFields, i?.isOptionalScrutinee)].filter(
          Boolean,
        );
      if (d.kind === "VariablePattern")
        return [`const { value: ${d.name.name} } = ${n}${l};`];
      if ((d.kind === "RecordPattern" || d.kind === "ArrayPattern") && z(d)) {
        let f = t.emitBindingTarget(d);
        if (f && f !== "[]" && f !== "{}" && f !== "_")
          return [`const { value: ${f} } = ${n}${l};`];
      }
      let m = s();
      return [
        `const { value: ${m} } = ${n}${l};`,
        ...W(t, d, m, { nextTemp: s }),
      ];
    }
    let a = t.getVariantFields?.(e.constructorName.name);
    if (a && a.length === e.args.length) {
      let d = [],
        l = [];
      for (let m = 0; m < a.length; m++) {
        let f = e.args[m];
        if (j(f).length !== 0)
          if (f.kind === "VariablePattern") d.push(`${a[m]}: ${f.name.name}`);
          else if (f.kind === "RecordPattern" && z(f)) {
            let h = le(t, f);
            h.length > 0 && d.push(`${a[m]}: { ${h.join(", ")} }`);
          } else if (f.kind === "ArrayPattern" && z(f)) {
            let h = t.emitBindingTarget(f);
            h && h !== "[]" && d.push(`${a[m]}: ${h}`);
          } else {
            let h = s();
            (d.push(`${a[m]}: ${h}`), l.push(...W(t, f, h, { nextTemp: s })));
          }
      }
      return d.length > 0 ? [`const { ${d.join(", ")} } = ${n};`, ...l] : l;
    }
    let c = s(),
      p = [],
      u = [];
    for (let d of e.args)
      if (j(d).length === 0) p.push("");
      else if (d.kind === "VariablePattern") p.push(d.name.name);
      else {
        let l = s();
        (p.push(l), u.push(...W(t, d, l, { nextTemp: s })));
      }
    return [
      `const { _tag: _, ...${c} } = ${n};`,
      `const [${p.join(", ")}] = Object.values(${c});`,
      ...u,
    ];
  }
  return [];
}
var ln = new Set([
    "Error",
    "TypeError",
    "RangeError",
    "SyntaxError",
    "ReferenceError",
    "URIError",
    "EvalError",
  ]),
  ft = class {
    constructor(e) {
      this.context = e;
    }
    context;
    emitMatchExpression(e, n, i) {
      if (e.isCatch) return this.emitCatchExpression(e);
      if (!e.scrutinee && !e.isPipeline)
        return this.emitIfElseMatch(e.arms, (T) => ji(this.context, T.pattern));
      let r = e.scrutinee?.kind === "Identifier" ? e.scrutinee.name : void 0;
      if (
        !!e.scrutinee &&
        !e.isPipeline &&
        e.arms.some((T) => !!T.guard) &&
        e.arms.every(
          (T) =>
            T.pattern.kind === "WildcardPattern" ||
            (r !== void 0 &&
              T.pattern.kind === "VariablePattern" &&
              T.pattern.name.name === r),
        )
      )
        return this.emitIfElseMatch(e.arms, (T) =>
          T.guard ? this.context.emitExpression(T.guard) : "true",
        );
      let o =
        e.scrutinee && !e.isPipeline
          ? this.context.getTypeNodeForExpression?.(e.scrutinee)
          : n;
      if (o?.kind === "TypeReferenceNode" && o.name.name === "JSNullish")
        return this.emitJSNullishMatch(e.scrutinee, e.arms);
      let a = e.arms.some((T) => {
          let y = T.pattern;
          return (
            y.kind === "ConstructorPattern" &&
            y.constructorName.name === "Failure" &&
            y.args.some(
              (w) =>
                w.kind === "ConstructorPattern" &&
                (w.constructorName.name === "Null" ||
                  w.constructorName.name === "Undefined"),
            )
          );
        }),
        c =
          o?.kind === "TypeReferenceNode" &&
          (o.name.name === "Result" ||
            (this.context.isTaggedUnionVariant?.(o.name.name, "Failure") ??
              !1));
      if (a && !c)
        throw new N(
          "Failure(Null) and Failure(Undefined) require a statically known JSNullish<T> scrutinee; add a JSNullish annotation before matching",
          e.span,
        );
      if (o?.kind === "TypeReferenceNode" && o.name.name === "JSOptional")
        return this.emitJSOptionalMatch(e.scrutinee, e.arms);
      this.context.requireTsPattern();
      let p = !!e.isPipeline,
        u = p
          ? `(($v) => ${this.context.emitTaggedMatch?.(void 0, e.arms, n, i) ?? "match($v)"}`
          : (this.context.emitTaggedMatch?.(e.scrutinee, e.arms) ??
            `match(${this.context.emitExpression(e.scrutinee)})`),
        d = e.scrutinee ? this.context.recordField(e.scrutinee) : void 0,
        l = d?.optional ? d.fields : void 0,
        m = e.scrutinee ? this.context.isOptionalValue(e.scrutinee) : !1,
        f = e.arms.some((T) => T.pattern.kind === "WildcardPattern"),
        h = e.arms[e.arms.length - 1],
        g = (T) =>
          T.kind === "LiteralPattern" && T.literal.kind === "BooleanLiteral",
        E = !!(h && !h.guard && g(h.pattern)),
        k = E && h && g(h.pattern) ? !h.pattern.literal.value : void 0,
        S =
          k !== void 0 &&
          e.arms
            .slice(0, -1)
            .some(
              (T) => !T.guard && g(T.pattern) && T.pattern.literal.value === k,
            ),
        $ = !f && E && S;
      for (let T = 0; T < e.arms.length; T++) {
        let y = e.arms[T],
          w = T === e.arms.length - 1,
          F,
          B;
        if (l) {
          let A = y.pattern;
          if (
            A.kind === "ConstructorPattern" &&
            A.constructorName.name === "Some" &&
            A.args.length === 1 &&
            A.args[0].kind === "VariablePattern"
          )
            F = A.args[0].name.name;
          else if (
            A.kind === "ConstructorPattern" &&
            A.constructorName.name === "Some" &&
            A.args.length === 1 &&
            A.args[0].kind === "RecordPattern"
          )
            B = A.args[0];
          else if (!(
            A.kind === "ConstructorPattern" &&
            A.constructorName.name === "Some" &&
            A.args.length === 1
          )) {
            if (!(
              A.kind === "WildcardPattern" ||
              (A.kind === "ConstructorPattern" &&
                A.constructorName.name === "None" &&
                A.args.length === 0)
            ))
              throw new N(
                "Match an optional record with Some(name), Some({...}), None, or _",
                A.span,
              );
          }
        }
        let x;
        if (e.scrutinee && this.context.getTypeNodeForExpression) {
          let A = this.context.getTypeNodeForExpression(e.scrutinee);
          A?.kind === "TypeReferenceNode" &&
          A.name.name === "Option" &&
          A.typeArgs?.length === 1
            ? (x = A.typeArgs[0])
            : (x = A);
        }
        F && l
          ? this.context.enterOptionalPayload(F, l, y, x)
          : B && l && this.context.enterOptionalRecordPattern?.(B, l, y, x);
        try {
          if ((y.pattern.kind === "WildcardPattern" && !y.guard) || ($ && w)) {
            let A = this.emitArmHandler(y.body, y.pattern, e.scrutinee, l);
            u += `
  .otherwise(${A})`;
          } else {
            let A = te(this.context, y.pattern),
              P = this.emitArmHandler(y.body, y.pattern, e.scrutinee, l);
            if (y.guard) {
              let v;
              if (y.pattern.kind === "RecordPattern") {
                let I =
                    e.scrutinee?.kind === "Identifier"
                      ? e.scrutinee.name
                      : void 0,
                  M = lt(this.context, y.pattern, "$matched");
                M.length > 0
                  ? (v = `($matched) => {
    ${[
      ...(I ? [`const ${I} = $matched;`] : []),
      ...M,
      `return ${C(this.context.emitExpression(y.guard), 4)};`,
    ].join(`
    `)}
  }`)
                  : I
                    ? (v = `(${I}) => ${this.context.emitExpression(y.guard)}`)
                    : (v = `($matched) => ${this.context.emitExpression(y.guard)}`);
              } else if (
                y.pattern.kind === "OrPattern" &&
                y.pattern.patterns.every((I) => I.kind === "RecordPattern")
              ) {
                let I =
                    e.scrutinee?.kind === "Identifier"
                      ? e.scrutinee.name
                      : void 0,
                  M = W(this.context, y.pattern, "$matched");
                M.length > 0
                  ? (v = `($matched) => {
    ${[
      ...(I ? [`const ${I} = $matched;`] : []),
      ...M,
      `return ${C(this.context.emitExpression(y.guard), 4)};`,
    ].join(`
    `)}
  }`)
                  : I
                    ? (v = `(${I}) => ${this.context.emitExpression(y.guard)}`)
                    : (v = `($matched) => ${this.context.emitExpression(y.guard)}`);
              } else {
                let I = j(y.pattern);
                if (I.length > 0) {
                  let M =
                      y.pattern.kind === "ConstructorPattern" &&
                      y.pattern.constructorName.name === "Some" &&
                      y.pattern.args.length === 1 &&
                      (y.pattern.args[0].kind === "VariablePattern" ||
                        (y.pattern.args[0].kind === "ArrayPattern" &&
                          z(y.pattern.args[0]))),
                    _ =
                      y.pattern.kind === "ConstructorPattern" &&
                      y.pattern.constructorName.name === "Some" &&
                      y.pattern.args.length === 1 &&
                      y.pattern.args[0].kind === "RecordPattern" &&
                      (z(y.pattern.args[0]) || J(y.pattern.args[0], l)),
                    K =
                      e.scrutinee?.kind === "Identifier" &&
                      this.context.isOptionalParameter(e.scrutinee.name),
                    H;
                  (_
                    ? (H = ut(this.context, y.pattern.args[0], l, K || m))
                    : y.pattern.kind === "VariablePattern"
                      ? (H = `const ${I[0]} = $matched;`)
                      : M
                        ? (H = `const { value: ${this.context.emitBindingTarget(y.pattern.args[0])} } = $matched;`)
                        : y.pattern.kind === "ConstructorPattern" &&
                            ln.has(y.pattern.constructorName.name)
                          ? (H = `const { ${I.join(", ")} } = $matched;`)
                          : (H = W(this.context, y.pattern, "$matched", {
                              isOptionalScrutinee: K || m,
                              payloadFields: l,
                            }).join(`
    `)),
                    (v = `($matched) => {
    ${H}
    return ${C(this.context.emitExpression(y.guard), 4)};
  }`));
                } else v = `() => ${this.context.emitExpression(y.guard)}`;
              }
              u += `
  .with(${A}, ${v}, ${P})`;
            } else
              u += `
  .with(${A}, ${P})`;
          }
        } finally {
          F && l
            ? this.context.leaveOptionalPayload()
            : B && l && this.context.leaveOptionalRecordPattern?.();
        }
      }
      return (
        !f &&
          !$ &&
          (u += `
  .exhaustive()`),
        p && (u += ")"),
        u
      );
    }
    emitArmHandler(e, n, i, r) {
      if (
        n?.kind === "ConstructorPattern" &&
        n.args.some((a) => a.kind === "VariablePattern") &&
        n.args.every((a) =>
          ["VariablePattern", "WildcardPattern", "LiteralPattern"].includes(
            a.kind,
          ),
        ) &&
        !ln.has(n.constructorName.name)
      ) {
        let a =
          n.constructorName.name === "Some" && n.args.length === 1
            ? ["value"]
            : this.context.getVariantFields?.(n.constructorName.name);
        if (a?.length === n.args.length) {
          let p = `({ ${n.args.flatMap((u, d) => (u.kind === "VariablePattern" ? [`${a[d]}: ${u.name.name}`] : [])).join(", ")} })`;
          return e.kind === "BlockStatement"
            ? `${p} => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
            : `${p} => ${this.context.emitArrowExpression(e)}`;
        }
      }
      if (n?.kind === "RecordPattern") {
        let a = i?.kind === "Identifier" ? i.name : void 0,
          c = lt(this.context, n, "$matched");
        if (c.length > 0) {
          let p = [];
          return (
            a && p.push(`const ${a} = $matched;`),
            p.push(...c),
            e.kind === "BlockStatement"
              ? `($matched) => {
    ${p.join(`
    `)}
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
              : `($matched) => {
    ${p.join(`
    `)}
    return ${C(this.context.emitExpression(e), 4)};
  }`
          );
        }
        return a
          ? e.kind === "BlockStatement"
            ? `(${a}) => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
            : `(${a}) => ${this.context.emitArrowExpression(e)}`
          : e.kind === "BlockStatement"
            ? `($matched) => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
            : `($matched) => ${this.context.emitArrowExpression(e)}`;
      }
      if (n?.kind === "ArrayPattern") {
        let a = i?.kind === "Identifier" ? i.name : void 0,
          c = j(n);
        if (
          c.length > 0 &&
          new Set(c).size === c.length &&
          (!a || !c.includes(a)) &&
          n.elements.every(
            (u) => u.kind === "VariablePattern" || u.kind === "WildcardPattern",
          )
        ) {
          let d = `({ ${n.elements.flatMap((l, m) => (l.kind === "VariablePattern" ? [`${m}: ${l.name.name}`] : [])).join(", ")} }${a ? `, ${a}` : ""})`;
          return e.kind === "BlockStatement"
            ? `${d} => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
            : `${d} => ${this.context.emitArrowExpression(e)}`;
        }
        let p = [];
        return (
          a && p.push(`const ${a} = $matched;`),
          p.push(...W(this.context, n, "$matched")),
          p.length > 0
            ? e.kind === "BlockStatement"
              ? `($matched) => {
    ${p.join(`
    `)}
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
              : `($matched) => {
    ${p.join(`
    `)}
    return ${C(this.context.emitExpression(e), 4)};
  }`
            : e.kind === "BlockStatement"
              ? `() => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
              : `() => ${this.context.emitArrowExpression(e)}`
        );
      }
      if (
        n?.kind === "OrPattern" &&
        n.patterns.every((a) => a.kind === "RecordPattern")
      ) {
        let a = i?.kind === "Identifier" ? i.name : void 0,
          c = n.patterns[0];
        if (c?.kind === "RecordPattern") {
          let u = ne(c),
            d = j(c);
          if (
            d.length > 0 &&
            new Set(d).size === d.length &&
            (!a || !d.includes(a)) &&
            n.patterns.every(
              (m) =>
                m.kind === "RecordPattern" &&
                ne(m) === u &&
                m.fields.every(
                  (f) =>
                    !f.isRest &&
                    (!f.pattern ||
                      [
                        "VariablePattern",
                        "WildcardPattern",
                        "LiteralPattern",
                      ].includes(f.pattern.kind)),
                ),
            )
          ) {
            let f = `({ ${le(this.context, c).join(", ")} }${a ? `, ${a}` : ""})`;
            return e.kind === "BlockStatement"
              ? `${f} => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
              : `${f} => ${this.context.emitArrowExpression(e)}`;
          }
        }
        let p = W(this.context, n, "$matched");
        if (p.length > 0) {
          let u = [];
          return (
            a && u.push(`const ${a} = $matched;`),
            u.push(...p),
            e.kind === "BlockStatement"
              ? `($matched) => {
    ${u.join(`
    `)}
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
              : `($matched) => {
    ${u.join(`
    `)}
    return ${C(this.context.emitExpression(e), 4)};
  }`
          );
        }
        return a
          ? e.kind === "BlockStatement"
            ? `(${a}) => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
            : `(${a}) => ${this.context.emitArrowExpression(e)}`
          : e.kind === "BlockStatement"
            ? `($matched) => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
            : `($matched) => ${this.context.emitArrowExpression(e)}`;
      }
      let s = n ? j(n) : [],
        o = i ? this.context.isOptionalValue(i) : !1;
      if (n?.kind === "ConstructorPattern" && ln.has(n.constructorName.name)) {
        if (s.length > 0) {
          let a = `const { ${s.join(", ")} } = $matched;`;
          return e.kind === "BlockStatement"
            ? `($matched) => {
    ${a}
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
            : `($matched) => {
    ${a}
    return ${C(this.context.emitExpression(e), 4)};
  }`;
        }
        return e.kind === "BlockStatement"
          ? `() => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
          : `() => ${this.context.emitArrowExpression(e)}`;
      }
      if (
        n?.kind === "ConstructorPattern" &&
        n.constructorName.name === "Some" &&
        n.args.length === 1
      ) {
        let a = n.args[0];
        if (a.kind === "RecordPattern" && (z(a) || J(a, r))) {
          if (!J(a, r)) {
            let p = le(this.context, a);
            if (p.length) {
              let u = `({ value: { ${p.join(", ")} } })`;
              return e.kind === "BlockStatement"
                ? `${u} => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
                : `${u} => ${this.context.emitArrowExpression(e)}`;
            }
          }
          let c = ut(this.context, a, r, o);
          return c
            ? e.kind === "BlockStatement"
              ? `($matched) => {
    ${c}
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
              : `($matched) => {
    ${c}
    return ${C(this.context.emitExpression(e), 4)};
  }`
            : e.kind === "BlockStatement"
              ? `() => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
              : `() => ${this.context.emitArrowExpression(e)}`;
        }
        if (a.kind === "LiteralPattern")
          return e.kind === "BlockStatement"
            ? `() => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
            : `() => ${this.context.emitArrowExpression(e)}`;
        if (a.kind === "ArrayPattern" && z(a)) {
          let c = this.context.emitBindingTarget(a);
          if (c && c !== "[]" && c !== "{}") {
            let p = `({ value: ${c} })`;
            return e.kind === "BlockStatement"
              ? `${p} => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
              : `${p} => ${this.context.emitArrowExpression(e)}`;
          }
        } else if (s.length > 0) {
          let c = W(this.context, n, "$matched", {
            isOptionalScrutinee: o,
            payloadFields: r,
          }).join(`
    `);
          return e.kind === "BlockStatement"
            ? `($matched) => {
    ${c}
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
            : `($matched) => {
    ${c}
    return ${C(this.context.emitExpression(e), 4)};
  }`;
        }
        return e.kind === "BlockStatement"
          ? `() => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
          : `() => ${this.context.emitArrowExpression(e)}`;
      }
      if (s.length > 0 && n) {
        let a =
          n.kind === "VariablePattern"
            ? `const { ${s[0]} } = $matched;`
            : W(this.context, n, "$matched", {
                isOptionalScrutinee: o,
                payloadFields: r,
              }).join(`
    `);
        return e.kind === "BlockStatement"
          ? `($matched) => {
    ${a}
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
          : `($matched) => {
    ${a}
    return ${C(this.context.emitExpression(e), 4)};
  }`;
      }
      return e.kind === "BlockStatement"
        ? `() => {
  ${C(this.context.emitFunctionBody(e), 2)}
  }`
        : `() => ${this.context.emitArrowExpression(e)}`;
    }
    emitIfElseMatch(e, n) {
      if (!e.some((o) => o.body.kind === "BlockStatement")) {
        let o = "";
        for (let a = 0; a < e.length; a++) {
          let c = e[a],
            p =
              (c.pattern.kind === "WildcardPattern" ||
                c.pattern.kind === "VariablePattern") &&
              !c.guard,
            u = this.context.emitExpression(c.body);
          if (p) {
            o += u;
            break;
          }
          if (a === e.length - 1) {
            o += `${n(c)} ? ${u} : (() => { throw new Error("Non-exhaustive match"); })()`;
            break;
          }
          o += `${n(c)} ? ${u} : `;
        }
        return `(${o})`;
      }
      let r = [],
        s = !1;
      for (let o = 0; o < e.length; o++) {
        let a = e[o],
          c =
            (a.pattern.kind === "WildcardPattern" ||
              a.pattern.kind === "VariablePattern") &&
            !a.guard,
          p =
            a.body.kind === "BlockStatement"
              ? this.context.emitFunctionBody(a.body)
              : `  return ${this.context.emitExpression(a.body)};`;
        if (o === 0) {
          if (c) {
            ((s = !0), r.push(p));
            break;
          }
          r.push(`if (${n(a)}) {
${p}
}`);
        } else if (c) {
          ((s = !0),
            r.push(`else {
${p}
}`));
          break;
        } else
          r.push(`else if (${n(a)}) {
${p}
}`);
      }
      return (
        s ||
          r.push(`else {
  throw new Error("Non-exhaustive match");
}`),
        `(() => {
  ${r.join(" ")}
})()`
      );
    }
    emitCatchExpression(e) {
      this.context.addEffectImport?.("Effect");
      let n = (s, o) => {
          if (s.kind === "OrPattern") return s.patterns.flatMap((p) => n(p, o));
          if (s.kind !== "ConstructorPattern")
            throw new Error("Invalid catch arm");
          let a = s.args[0],
            c = a?.kind === "VariablePattern" ? a.name.name : "";
          return [
            `${JSON.stringify(s.constructorName.name)}: (${c}) => {
${o}
}`,
          ];
        },
        r = `{
${e.arms.flatMap((s) => n(s.pattern, this.context.emitFunctionBody(s.body)))
  .join(`,
`)}
}`;
      return e.isPipeline || !e.scrutinee
        ? `(__catchInput) => Effect.catchTags(__catchInput, ${r})`
        : `Effect.catchTags(${this.context.emitExpression(e.scrutinee)}, ${r})`;
    }
    emitJSNullishMatch(e, n) {
      if (!n.length)
        throw new N(
          "JSNullish match requires at least one arm",
          e?.span ?? {
            start: { line: 1, column: 1, offset: 0 },
            end: { line: 1, column: 1, offset: 0 },
          },
        );
      let i = "$jsNullish",
        r = e ? `const ${i} = ${this.context.emitExpression(e)};` : "",
        s = [],
        o = !1,
        a = !1,
        c = !1,
        p = !1,
        u = !1;
      for (let l of n) {
        let m = l.pattern,
          f,
          h,
          g;
        if (m.kind === "WildcardPattern" || m.kind === "VariablePattern")
          ((f = "true"),
            (g = "all"),
            m.kind === "VariablePattern" && (h = m.name.name));
        else if (
          m.kind === "ConstructorPattern" &&
          m.constructorName.name === "Success"
        ) {
          let T = m.args[0];
          if (
            m.args.length !== 1 ||
            (T.kind !== "VariablePattern" && T.kind !== "WildcardPattern")
          )
            throw new N(
              "JSNullish Success expects one variable or '_' pattern",
              m.span,
            );
          ((f = `(${i} !== null && ${i} !== undefined)`),
            (g = "success"),
            T.kind === "VariablePattern" && (h = T.name.name));
        } else if (
          m.kind === "ConstructorPattern" &&
          m.constructorName.name === "Failure"
        ) {
          let T = m.args[0];
          if (m.args.length !== 1)
            throw new N(
              "JSNullish Failure expects Null, Undefined, a variable, or '_'",
              m.span,
            );
          if (
            T.kind === "ConstructorPattern" &&
            T.args.length === 0 &&
            T.constructorName.name === "Null"
          )
            ((f = `(${i} === null)`), (g = "null"));
          else if (
            T.kind === "ConstructorPattern" &&
            T.args.length === 0 &&
            T.constructorName.name === "Undefined"
          )
            ((f = `(${i} === undefined)`), (g = "undefined"));
          else if (T.kind === "VariablePattern" || T.kind === "WildcardPattern")
            ((f = `(${i} === null || ${i} === undefined)`),
              (g = "failure"),
              T.kind === "VariablePattern" && (h = T.name.name));
          else
            throw new N(
              "JSNullish Failure expects Null, Undefined, a variable, or '_'",
              m.span,
            );
        } else
          throw new N(
            "Match JSNullish using Success(value), Failure(Null), Failure(Undefined), or '_'",
            m.span,
          );
        if (l.guard) {
          let T = this.context.emitExpression(l.guard),
            y = h
              ? `(() => {
  const ${h} = ${i};
  return (${T});
})()`
              : `(${T})`;
          f = f === "true" ? y : `${f} && ${y}`;
        } else
          ((o ||= g === "success" || g === "all"),
            (a ||= g === "null" || g === "failure" || g === "all"),
            (c ||= g === "undefined" || g === "failure" || g === "all"),
            (p ||= g === "all"));
        let E = this.context.emitFunctionBody(l.body),
          k = !l.guard && o && a && c,
          S = k && g === "failure" ? `${i} as null | undefined` : i,
          $ = h
            ? `  const ${h} = ${S};
`
            : "";
        if ((g === "all" || k) && !l.guard) {
          (s.push(`${s.length ? "else " : ""}{
${$}${E}
}`),
            (u = !0));
          break;
        }
        s.push(`${s.length ? "else " : ""}if (${f}) {
${$}${E}
}`);
      }
      u ||
        p ||
        (o && a && c
          ? s.push(`else {
  const __exhaustive: never = ${i};
  return __exhaustive;
}`)
          : s.push(`else {
  const __nonExhaustive: never = ${i};
  void __nonExhaustive;
  throw new Error("Non-exhaustive JSNullish match");
}`));
      let d = r
        ? `  ${r}
  ${s.join(" ")}`
        : `  ${s.join(" ")}`;
      return e
        ? `(() => {
${d}
})()`
        : `(${i}) => {
${d}
}`;
    }
    emitJSOptionalMatch(e, n) {
      let i = e.kind === "Identifier" ? e.name : "$jsOpt",
        r =
          e.kind === "Identifier"
            ? ""
            : `const $jsOpt = ${this.context.emitExpression(e)};
  `,
        s = n.some(
          (l) =>
            (l.pattern.kind === "WildcardPattern" ||
              l.pattern.kind === "VariablePattern") &&
            !l.guard,
        ),
        o = n.some(
          (l) =>
            l.pattern.kind === "ConstructorPattern" &&
            l.pattern.constructorName.name === "Some" &&
            !l.guard,
        ),
        a = n.some(
          (l) =>
            l.pattern.kind === "ConstructorPattern" &&
            l.pattern.constructorName.name === "None" &&
            !l.guard &&
            ((l.pattern.args ?? []).length === 0 ||
              l.pattern.args[0]?.kind === "WildcardPattern"),
        ),
        c = n.some(
          (l) =>
            l.pattern.kind === "ConstructorPattern" &&
            l.pattern.constructorName.name === "None" &&
            !l.guard &&
            ((l.pattern.args?.[0]?.kind === "VariablePattern" &&
              l.pattern.args[0].name.name === "null") ||
              (l.pattern.args?.[0]?.kind === "ConstructorPattern" &&
                l.pattern.args[0].constructorName.name === "Null")),
        ),
        p = n.some(
          (l) =>
            l.pattern.kind === "ConstructorPattern" &&
            l.pattern.constructorName.name === "None" &&
            !l.guard &&
            ((l.pattern.args?.[0]?.kind === "VariablePattern" &&
              l.pattern.args[0].name.name === "undefined") ||
              (l.pattern.args?.[0]?.kind === "ConstructorPattern" &&
                l.pattern.args[0].constructorName.name === "Undefined")),
        ),
        u = s || (o && (a || (c && p))),
        d = [];
      for (let l = 0; l < n.length; l++) {
        let m = n[l],
          f = m.pattern,
          h =
            (f.kind === "WildcardPattern" || f.kind === "VariablePattern") &&
            !m.guard,
          g = [],
          E = "true";
        if (f.kind === "ConstructorPattern") {
          if (f.constructorName.name === "Some")
            ((E = `(${i} !== null && ${i} !== undefined)`),
              f.args.length === 1 &&
                f.args[0].kind === "VariablePattern" &&
                g.push(`const ${f.args[0].name.name} = ${i};`));
          else if (f.constructorName.name === "None") {
            let T = f.args[0];
            (T?.kind === "VariablePattern" && T.name.name === "undefined") ||
            (T?.kind === "ConstructorPattern" &&
              T.constructorName.name === "Undefined")
              ? (E = `(${i} === undefined)`)
              : (T?.kind === "VariablePattern" && T.name.name === "null") ||
                  (T?.kind === "ConstructorPattern" &&
                    T.constructorName.name === "Null")
                ? (E = `(${i} === null)`)
                : (E = `(${i} === null || ${i} === undefined)`);
          }
        } else
          f.kind === "VariablePattern" &&
            g.push(`const ${f.name.name} = ${i};`);
        if (m.guard) {
          let T = this.context.emitExpression(m.guard),
            y = g.length
              ? `(() => { ${g.join(" ")} return (${T}); })()`
              : `(${T})`;
          E = E === "true" ? y : `(${E} && ${y})`;
        }
        let k =
            m.body.kind === "BlockStatement"
              ? this.context.emitFunctionBody(m.body)
              : `  return ${this.context.emitExpression(m.body)};`,
          S =
            g.length > 0
              ? `  ${g.join(`
  `)}
${k}`
              : k,
          $ = l === n.length - 1;
        if (l === 0) {
          if (h) {
            d.push(S);
            break;
          }
          d.push(`if (${E}) {
${S}
}`);
        } else if (h || ($ && !m.guard && f.kind !== "ConstructorPattern")) {
          d.push(`else {
${S}
}`);
          break;
        } else if (u && $ && !m.guard && f.kind === "ConstructorPattern") {
          d.push(`else {
${S}
}`);
          break;
        } else
          d.push(`else if (${E}) {
${S}
}`);
      }
      return (
        u ||
          d.push(`else {
  const __nonExhaustive: never = ${i};
  return __nonExhaustive;
}`),
        `(() => {
  ${r}${d.join(" ")}
})()`
      );
    }
  };
var mt = {
    Cookies: "effect/http",
    Headers: "effect/http",
    HttpClient: "effect/http",
    HttpClientRequest: "effect/http",
    HttpClientResponse: "effect/http",
    HttpServerResponse: "effect/http",
    UrlParams: "effect/http",
  },
  O = (...t) => t,
  fe = {
    Array: O(
      "ensure",
      "fromRecord",
      "fromOption",
      "match",
      "matchLeft",
      "matchRight",
      "prepend",
      "prependAll",
      "append",
      "appendAll",
      "scan",
      "scanRight",
      "isArray",
      "isArrayEmpty",
      "isReadonlyArrayEmpty",
      "isArrayNonEmpty",
      "isReadonlyArrayNonEmpty",
      "length",
      "get",
      "getUnsafe",
      "unprepend",
      "unappend",
      "head",
      "headNonEmpty",
      "last",
      "lastNonEmpty",
      "tail",
      "tailNonEmpty",
      "init",
      "initNonEmpty",
      "take",
      "takeRight",
      "takeWhile",
      "takeWhileFilter",
      "span",
      "drop",
      "dropRight",
      "dropWhile",
      "dropWhileFilter",
      "findFirstIndex",
      "findLastIndex",
      "findFirst",
      "findFirstWithIndex",
      "findLast",
      "insertAt",
      "replace",
      "modify",
      "remove",
      "reverse",
      "sort",
      "sortWith",
      "sortBy",
      "zip",
      "zipWith",
      "unzip",
      "intersperse",
      "modifyHeadNonEmpty",
      "setHeadNonEmpty",
      "modifyLastNonEmpty",
      "setLastNonEmpty",
      "rotate",
      "contains",
      "chop",
      "splitAt",
      "splitAtNonEmpty",
      "split",
      "splitWhere",
      "copy",
      "pad",
      "chunksOf",
      "window",
      "groupWith",
      "group",
      "groupBy",
      "unionWith",
      "union",
      "intersection",
      "difference",
      "map",
      "flatMap",
      "flatten",
      "getSomes",
      "getFailures",
      "getSuccesses",
      "filterMap",
      "filter",
      "partition",
      "separate",
      "reduce",
      "reduceRight",
      "flatMapNullishOr",
      "every",
      "some",
      "extend",
      "min",
      "max",
      "forEach",
      "dedupeWith",
      "dedupe",
      "dedupeAdjacentWith",
      "dedupeAdjacent",
      "join",
      "mapAccum",
      "cartesianWith",
      "cartesian",
      "bind",
      "bindTo",
      "countBy",
      "let",
    ),
    Option: O(
      "isNone",
      "isSome",
      "match",
      "getSuccess",
      "getFailure",
      "getOrElse",
      "orElse",
      "orElseSome",
      "orElseResult",
      "getOrNull",
      "getOrUndefined",
      "getOrThrowWith",
      "getOrThrow",
      "map",
      "as",
      "asVoid",
      "flatMap",
      "andThen",
      "flatMapNullishOr",
      "flatten",
      "zipRight",
      "zipLeft",
      "tap",
      "product",
      "productMany",
      "zipWith",
      "reduceCompact",
      "toArray",
      "partitionMap",
      "filterMap",
      "filter",
      "contains",
      "exists",
      "bindTo",
      "bind",
      "let",
    ),
    Result: O(
      "fromNullishOr",
      "fromOption",
      "isFailure",
      "isSuccess",
      "getSuccess",
      "getFailure",
      "mapBoth",
      "mapError",
      "map",
      "match",
      "filterOrFail",
      "merge",
      "getOrElse",
      "getOrNull",
      "getOrUndefined",
      "getOrThrowWith",
      "getOrThrow",
      "orElse",
      "flatMap",
      "andThen",
      "flip",
      "bind",
      "bindTo",
      "transposeOption",
      "transposeMapOption",
      "tap",
      "let",
    ),
    Chunk: O(
      "fromIterable",
      "toArray",
      "toReadonlyArray",
      "reverse",
      "get",
      "fromArrayUnsafe",
      "fromNonEmptyArrayUnsafe",
      "getUnsafe",
      "append",
      "prepend",
      "take",
      "drop",
      "dropRight",
      "dropWhile",
      "prependAll",
      "appendAll",
      "filterMap",
      "filter",
      "filterMapWhile",
      "compact",
      "flatMap",
      "forEach",
      "flatten",
      "chunksOf",
      "intersection",
      "isEmpty",
      "isNonEmpty",
      "head",
      "headUnsafe",
      "headNonEmpty",
      "last",
      "lastUnsafe",
      "lastNonEmpty",
      "map",
      "mapAccum",
      "partition",
      "separate",
      "size",
      "sort",
      "sortWith",
      "splitAt",
      "splitNonEmptyAt",
      "split",
      "splitWhere",
      "tail",
      "tailNonEmpty",
      "takeRight",
      "takeWhile",
      "union",
      "dedupe",
      "dedupeAdjacent",
      "unzip",
      "zipWith",
      "zip",
      "remove",
      "modify",
      "replace",
      "contains",
      "findFirst",
      "findFirstIndex",
      "findLast",
      "findLastIndex",
      "every",
      "some",
      "join",
      "reduce",
      "reduceRight",
      "difference",
    ),
    Effect: O(
      "forEach",
      "head",
      "bindTo",
      "bind",
      "transposeOption",
      "flatMap",
      "flatten",
      "andThen",
      "tap",
      "result",
      "option",
      "exit",
      "map",
      "as",
      "asSome",
      "asVoid",
      "flip",
      "zip",
      "zipWith",
      "catchTag",
      "catchTags",
      "catchReason",
      "catchReasons",
      "unwrapReason",
      "catchCause",
      "catchDefect",
      "catchIf",
      "catchFilter",
      "catchNoSuchElement",
      "catchCauseIf",
      "catchCauseFilter",
      "mapError",
      "mapBoth",
      "orDie",
      "tapError",
      "tapErrorTag",
      "tapCause",
      "tapCauseIf",
      "tapCauseFilter",
      "tapDefect",
      "eventually",
      "retry",
      "retryOrElse",
      "sandbox",
      "orElseSucceed",
      "timeout",
      "timeoutOption",
      "timeoutOrElse",
      "delay",
      "timed",
      "race",
      "raceFirst",
      "filterOrElse",
      "filterMapOrElse",
      "filterOrFail",
      "filterMapOrFail",
      "when",
      "match",
      "matchEager",
      "matchCause",
      "matchCauseEager",
      "matchCauseEffectEager",
      "matchCauseEffect",
      "matchEffect",
      "isFailure",
      "isSuccess",
      "provide",
      "provideContext",
      "setContext",
      "updateContext",
      "updateService",
      "provideService",
      "provideServiceEffect",
      "scoped",
      "ensuring",
      "onError",
      "onErrorIf",
      "onErrorFilter",
      "onExit",
      "onExitIf",
      "onExitFilter",
      "cached",
      "cachedWithTTL",
      "cachedInvalidateWithTTL",
      "interruptible",
      "onInterrupt",
      "uninterruptible",
      "repeat",
      "repeatOrElse",
      "replicate",
      "replicateEffect",
      "schedule",
      "scheduleFrom",
      "linkSpans",
      "withSpan",
      "withSpanScoped",
      "withParentSpan",
      "request",
      "forkIn",
      "awaitAllChildren",
      "track",
      "trackSuccesses",
      "trackErrors",
      "trackDefects",
      "trackDuration",
      "mapEager",
      "mapErrorEager",
      "mapBothEager",
      "flatMapEager",
      "catchEager",
      "let",
      "catch",
    ),
    Schedule: O(
      "addDelay",
      "concat",
      "concatResult",
      "map",
      "modifyDelay",
      "jittered",
      "passthrough",
      "tap",
      "upTo",
      "setInputType",
      "while",
    ),
    Layer: O(
      "buildWithMemoMap",
      "build",
      "buildWithScope",
      "unwrap",
      "merge",
      "provide",
      "provideMerge",
      "flatMap",
      "tap",
      "tapError",
      "tapCause",
      "orDie",
      "catchTag",
      "catchCause",
      "fresh",
      "launch",
      "withSpan",
      "withParentSpan",
      "catch",
    ),
    Stream: O(
      "scoped",
      "map",
      "as",
      "mapBoth",
      "mapArray",
      "mapEffect",
      "mapArrayEffect",
      "result",
      "tap",
      "tapBoth",
      "tapSink",
      "flatMap",
      "switchMap",
      "flattenArray",
      "drain",
      "drainFork",
      "repeat",
      "schedule",
      "timeout",
      "timeoutOrElse",
      "repeatElements",
      "forever",
      "flattenIterable",
      "flattenTake",
      "concat",
      "prepend",
      "merge",
      "mergeEffect",
      "mergeResult",
      "zip",
      "zipFlatten",
      "zipWithIndex",
      "zipWithNext",
      "zipWithPrevious",
      "zipWithPreviousAndNext",
      "filter",
      "filterMap",
      "filterEffect",
      "filterMapEffect",
      "partitionQueue",
      "partitionEffect",
      "partition",
      "when",
      "peel",
      "buffer",
      "bufferArray",
      "catchCause",
      "catchDefect",
      "tapCause",
      "tapError",
      "tapErrorTag",
      "tapDefect",
      "catchIf",
      "catchFilter",
      "catchTag",
      "catchTags",
      "catchReason",
      "catchReasons",
      "unwrapReason",
      "mapError",
      "catchCauseIf",
      "catchCauseFilter",
      "orElseIfEmpty",
      "orElseSucceed",
      "orDie",
      "retry",
      "withExecutionPlan",
      "take",
      "limitBytes",
      "takeRight",
      "takeUntil",
      "takeUntilEffect",
      "takeWhile",
      "takeWhileFilter",
      "takeWhileEffect",
      "drop",
      "dropUntil",
      "dropUntilEffect",
      "dropWhile",
      "dropWhileFilter",
      "dropWhileEffect",
      "dropRight",
      "chunks",
      "rechunk",
      "sliding",
      "slidingSize",
      "split",
      "combine",
      "combineArray",
      "mapAccum",
      "mapAccumArray",
      "mapAccumEffect",
      "mapAccumArrayEffect",
      "scan",
      "scanEffect",
      "debounce",
      "throttleEffect",
      "throttle",
      "grouped",
      "groupedWithin",
      "groupBy",
      "groupByKey",
      "groupAdjacentBy",
      "transduce",
      "aggregate",
      "aggregateWithin",
      "broadcastN",
      "broadcast",
      "share",
      "pipeThroughChannel",
      "pipeThroughChannelOrFail",
      "pipeThrough",
      "collect",
      "accumulate",
      "changes",
      "changesWith",
      "changesWithEffect",
      "encodeText",
      "splitLines",
      "intersperse",
      "intersperseAffixes",
      "interleave",
      "interleaveWith",
      "interruptWhen",
      "haltWhen",
      "onExit",
      "onError",
      "onStart",
      "onFirst",
      "onEnd",
      "ensuring",
      "provide",
      "provideContext",
      "provideService",
      "provideServiceEffect",
      "updateContext",
      "updateService",
      "withSpan",
      "bind",
      "bindEffect",
      "bindTo",
      "run",
      "runCollect",
      "runCount",
      "runSum",
      "runFold",
      "runFoldEffect",
      "runHead",
      "runLast",
      "runForEach",
      "runForEachWhile",
      "runForEachArray",
      "runDrain",
      "toPull",
      "mkString",
      "mkArrayBuffer",
      "mkUint8Array",
      "toReadableStreamWith",
      "toReadableStream",
      "toReadableStreamEffect",
      "toAsyncIterableWith",
      "toAsyncIterableEffect",
      "toAsyncIterable",
      "runIntoPubSub",
      "toPubSub",
      "toPubSubTake",
      "toQueue",
      "runIntoQueue",
      "catch",
      "let",
    ),
    Schema: O(
      "annotate",
      "annotateEncoded",
      "annotateKey",
      "toStandardJSONSchemaV1",
      "encodeKeys",
      "extendTo",
      "check",
      "fromBrand",
      "catchDecoding",
      "catchDecodingWithContext",
      "catchEncoding",
      "catchEncodingWithContext",
      "decode",
      "encode",
      "withDecodingDefaultKey",
      "withDecodingDefaultTypeKey",
      "withDecodingDefault",
      "withDecodingDefaultType",
      "toTaggedUnion",
      "overrideToFormatter",
      "overrideToEquivalence",
    ),
    String: O(
      "concat",
      "toUpperCase",
      "toLowerCase",
      "capitalize",
      "uncapitalize",
      "replace",
      "trim",
      "trimStart",
      "trimEnd",
      "slice",
      "isEmpty",
      "isNonEmpty",
      "length",
      "split",
      "includes",
      "startsWith",
      "endsWith",
      "charCodeAt",
      "substring",
      "at",
      "charAt",
      "codePointAt",
      "indexOf",
      "lastIndexOf",
      "localeCompare",
      "match",
      "matchAll",
      "normalize",
      "padEnd",
      "padStart",
      "repeat",
      "replaceAll",
      "search",
      "toLocaleLowerCase",
      "toLocaleUpperCase",
      "takeLeft",
      "takeRight",
      "linesIterator",
      "stripMarginWith",
      "stripMargin",
      "snakeToCamel",
      "snakeToPascal",
      "snakeToKebab",
      "camelToSnake",
      "pascalToSnake",
      "kebabToSnake",
      "noCase",
      "pascalCase",
      "camelCase",
      "constantCase",
      "configCase",
      "kebabCase",
      "snakeCase",
    ),
    Record: O(
      "isEmptyRecord",
      "isEmptyReadonlyRecord",
      "fromIterableWith",
      "collect",
      "toEntries",
      "size",
      "has",
      "get",
      "modify",
      "replace",
      "remove",
      "pop",
      "map",
      "mapKeys",
      "mapEntries",
      "filterMap",
      "filter",
      "getSomes",
      "getFailures",
      "getSuccesses",
      "partition",
      "separate",
      "keys",
      "values",
      "set",
      "isSubrecord",
      "reduce",
      "every",
      "some",
      "union",
      "intersection",
      "difference",
      "findFirst",
    ),
    HashMap: O(
      "isEmpty",
      "get",
      "getHash",
      "getUnsafe",
      "has",
      "hasHash",
      "hasBy",
      "set",
      "keys",
      "values",
      "toValues",
      "entries",
      "toEntries",
      "size",
      "beginMutation",
      "endMutation",
      "mutate",
      "modifyAt",
      "modifyHash",
      "modify",
      "union",
      "remove",
      "removeMany",
      "setMany",
      "map",
      "flatMap",
      "forEach",
      "reduce",
      "filter",
      "compact",
      "filterMap",
      "findFirst",
      "some",
      "every",
    ),
    HashSet: O(
      "add",
      "has",
      "remove",
      "size",
      "isEmpty",
      "union",
      "intersection",
      "difference",
      "isSubset",
      "map",
      "filter",
      "some",
      "every",
      "reduce",
    ),
    DateTime: O(
      "isUtc",
      "isZoned",
      "clamp",
      "toUtc",
      "setZone",
      "setZoneOffset",
      "zoneToString",
      "setZoneNamed",
      "setZoneNamedUnsafe",
      "distance",
      "min",
      "max",
      "isGreaterThan",
      "isGreaterThanOrEqualTo",
      "isLessThan",
      "isLessThanOrEqualTo",
      "between",
      "isFuture",
      "isFutureUnsafe",
      "isPast",
      "isPastUnsafe",
      "toDateUtc",
      "toDate",
      "zonedOffset",
      "zonedOffsetIso",
      "toEpochMillis",
      "toEpochSeconds",
      "removeTime",
      "toParts",
      "toPartsUtc",
      "getPartUtc",
      "getPart",
      "setParts",
      "setPartsUtc",
      "setZoneCurrent",
      "withCurrentZone",
      "mutate",
      "mutateUtc",
      "mapEpochMillis",
      "withDate",
      "withDateUtc",
      "match",
      "addDuration",
      "subtractDuration",
      "add",
      "subtract",
      "startOf",
      "endOf",
      "nearest",
      "format",
      "formatLocal",
      "formatUtc",
      "formatIntl",
      "formatIso",
      "formatIsoDate",
      "formatIsoDateUtc",
      "formatIsoOffset",
      "formatIsoZoned",
    ),
    Config: O(
      "map",
      "flatMap",
      "mapEffect",
      "orElse",
      "withDefault",
      "option",
      "nested",
    ),
    Cause: O(
      "isCause",
      "isReason",
      "isFailReason",
      "isDieReason",
      "isInterruptReason",
      "hasInterruptsOnly",
      "map",
      "combine",
      "squash",
      "hasFails",
      "findFail",
      "findError",
      "hasDies",
      "findDie",
      "findDefect",
      "hasInterrupts",
      "findInterrupt",
      "interruptors",
      "filterInterruptors",
      "annotate",
      "reasonAnnotations",
      "annotations",
    ),
    Exit: O(
      "isSuccess",
      "isFailure",
      "hasFails",
      "hasDies",
      "hasInterrupts",
      "filterSuccess",
      "filterValue",
      "filterFailure",
      "filterCause",
      "match",
      "map",
      "mapError",
      "mapBoth",
      "asVoid",
      "getSuccess",
      "getCause",
      "findErrorOption",
    ),
    Redacted: O("value", "wipeUnsafe"),
    Deferred: O(
      "complete",
      "completeWith",
      "done",
      "fail",
      "failSync",
      "failCause",
      "failCauseSync",
      "die",
      "dieSync",
      "interrupt",
      "interruptWith",
      "isDone",
      "isDoneUnsafe",
      "poll",
      "succeed",
      "sync",
      "into",
      "await",
    ),
    Queue: O(
      "asEnqueue",
      "asDequeue",
      "offer",
      "offerAll",
      "fail",
      "failCause",
      "end",
      "endUnsafe",
      "interrupt",
      "shutdown",
      "shutdownUnsafe",
      "clear",
      "takeAll",
      "collect",
      "takeN",
      "takeBetween",
      "take",
      "poll",
      "peek",
      "takeUnsafe",
      "flushUnsafe",
      "flush",
      "size",
      "isFull",
      "sizeUnsafe",
      "isFullUnsafe",
      "into",
      "await",
    ),
    PubSub: O(
      "capacity",
      "size",
      "sizeUnsafe",
      "isFull",
      "isEmpty",
      "shutdown",
      "end",
      "endUnsafe",
      "isShutdown",
      "isShutdownUnsafe",
      "awaitShutdown",
      "publish",
      "publishUnsafe",
      "publishAll",
      "subscribe",
      "take",
      "takeAll",
      "takeUpTo",
      "takeBetween",
      "remaining",
      "remainingUnsafe",
    ),
    Fiber: O(
      "awaitAll",
      "join",
      "joinAll",
      "interrupt",
      "interruptAs",
      "runIn",
      "await",
    ),
    HttpClient: O(
      "transform",
      "transformResponse",
      "catchTag",
      "catchTags",
      "filterOrElse",
      "filterOrFail",
      "filterStatus",
      "filterStatusOk",
      "mapRequest",
      "mapRequestEffect",
      "mapRequestInput",
      "mapRequestInputEffect",
      "retry",
      "retryTransient",
      "timeout",
      "withRateLimiter",
      "withCircuitBreaker",
      "tap",
      "tapError",
      "tapRequest",
      "withCookiesRef",
      "withScope",
      "followRedirects",
      "catch",
    ),
    HttpClientRequest: O(
      "modify",
      "setMethod",
      "setHeader",
      "setHeaders",
      "updateHeaders",
      "removeHeader",
      "basicAuth",
      "bearerToken",
      "accept",
      "acceptJson",
      "upgrade",
      "setUrl",
      "prependUrl",
      "appendUrl",
      "updateUrl",
      "setUrlParam",
      "setUrlParams",
      "appendUrlParam",
      "appendUrlParams",
      "setHash",
      "removeHash",
      "setBody",
      "compressBody",
      "bodyUint8Array",
      "bodyText",
      "bodyJson",
      "bodyJsonUnsafe",
      "bodyUrlParams",
      "bodyFormData",
      "bodyFormDataRecord",
      "bodyStream",
      "bodyFile",
      "toUrl",
    ),
    HttpClientResponse: O(
      "toWeb",
      "schemaJson",
      "schemaNoBody",
      "matchStatus",
      "filterStatus",
      "filterStatusOk",
    ),
    HttpServerResponse: O(
      "setHeader",
      "removeHeader",
      "setHeaders",
      "removeCookie",
      "replaceCookies",
      "setCookie",
      "expireCookie",
      "setCookieUnsafe",
      "expireCookieUnsafe",
      "updateCookies",
      "mergeCookies",
      "setCookies",
      "setCookiesUnsafe",
      "setBody",
      "setStatus",
    ),
    Headers: O(
      "has",
      "get",
      "set",
      "setAll",
      "merge",
      "remove",
      "removeMany",
      "redact",
      "formatHttpDate",
      "formatRetryAfter",
    ),
    Cookies: O(
      "isEmpty",
      "setCookie",
      "setAllCookie",
      "merge",
      "remove",
      "get",
      "getValue",
      "set",
      "setUnsafe",
      "expireCookie",
      "expireCookieUnsafe",
      "setAll",
      "setAllUnsafe",
      "serializeCookie",
      "toCookieHeader",
      "toRecord",
      "toSetCookieHeaders",
      "mergeIntoArray",
      "toRequestCookieHeader",
    ),
    UrlParams: O(
      "getAll",
      "getFirst",
      "getLast",
      "set",
      "transform",
      "setAll",
      "append",
      "appendAll",
      "remove",
      "toRecord",
      "toReadonlyRecord",
      "redact",
    ),
  };
function fn(t) {
  return Object.keys(fe).filter((e) => fe[e].includes(t));
}
var ht = new Set([
    ...Object.keys(fe),
    "Context",
    "Data",
    "Duration",
    "Equal",
    "Number",
    "pipe",
  ]),
  mn = new Map([
    [
      "map",
      {
        category: "array",
        replacement: "Array.map",
        pipeline: "|> Array.map(...)",
      },
    ],
    [
      "filter",
      {
        category: "array",
        replacement: "Array.filter",
        pipeline: "|> Array.filter(...)",
      },
    ],
    [
      "reduce",
      {
        category: "array",
        replacement: "Array.reduce",
        pipeline: "|> Array.reduce(...)",
      },
    ],
    [
      "reduceRight",
      {
        category: "array",
        replacement: "Array.reduceRight",
        pipeline: "|> Array.reduceRight(...)",
      },
    ],
    [
      "flatMap",
      {
        category: "array",
        replacement: "Array.flatMap",
        pipeline: "|> Array.flatMap(...)",
      },
    ],
    [
      "flat",
      {
        category: "array",
        replacement: "Array.flatten",
        pipeline: "|> Array.flatten",
      },
    ],
    [
      "find",
      {
        category: "array",
        replacement: "Array.findFirst",
        pipeline: "|> Array.findFirst(...)",
      },
    ],
    [
      "findIndex",
      {
        category: "array",
        replacement: "Array.findFirstIndex",
        pipeline: "|> Array.findFirstIndex(...)",
      },
    ],
    [
      "findLast",
      {
        category: "array",
        replacement: "Array.findLast",
        pipeline: "|> Array.findLast(...)",
      },
    ],
    [
      "findLastIndex",
      {
        category: "array",
        replacement: "Array.findLastIndex",
        pipeline: "|> Array.findLastIndex(...)",
      },
    ],
    [
      "some",
      {
        category: "array",
        replacement: "Array.some",
        pipeline: "|> Array.some(...)",
      },
    ],
    [
      "every",
      {
        category: "array",
        replacement: "Array.every",
        pipeline: "|> Array.every(...)",
      },
    ],
    [
      "sort",
      {
        category: "array",
        replacement: "Array.sort",
        pipeline: "|> Array.sort(...)",
      },
    ],
    [
      "reverse",
      {
        category: "array",
        replacement: "Array.reverse",
        pipeline: "|> Array.reverse",
      },
    ],
    [
      "push",
      {
        category: "array",
        replacement: "Array.append",
        pipeline: "|> Array.append(...)",
      },
    ],
    [
      "pop",
      {
        category: "array",
        replacement: "Array.unappend",
        pipeline: "|> Array.unappend",
      },
    ],
    [
      "shift",
      {
        category: "array",
        replacement: "Array.unprepend",
        pipeline: "|> Array.unprepend",
      },
    ],
    [
      "unshift",
      {
        category: "array",
        replacement: "Array.prepend",
        pipeline: "|> Array.prepend(...)",
      },
    ],
    [
      "splice",
      {
        category: "array",
        replacement: "Array.remove / Array.modify",
        pipeline: "Array.remove(...)",
      },
    ],
    [
      "trim",
      {
        category: "string",
        replacement: "String.trim",
        pipeline: "|> String.trim",
      },
    ],
    [
      "trimStart",
      {
        category: "string",
        replacement: "String.trimStart",
        pipeline: "|> String.trimStart",
      },
    ],
    [
      "trimEnd",
      {
        category: "string",
        replacement: "String.trimEnd",
        pipeline: "|> String.trimEnd",
      },
    ],
    [
      "toLowerCase",
      {
        category: "string",
        replacement: "String.toLowerCase",
        pipeline: "|> String.toLowerCase",
      },
    ],
    [
      "toUpperCase",
      {
        category: "string",
        replacement: "String.toUpperCase",
        pipeline: "|> String.toUpperCase",
      },
    ],
    [
      "toLocaleLowerCase",
      {
        category: "string",
        replacement: "String.toLocaleLowerCase",
        pipeline: "|> String.toLocaleLowerCase",
      },
    ],
    [
      "toLocaleUpperCase",
      {
        category: "string",
        replacement: "String.toLocaleUpperCase",
        pipeline: "|> String.toLocaleUpperCase",
      },
    ],
    [
      "startsWith",
      {
        category: "string",
        replacement: "String.startsWith",
        pipeline: "|> String.startsWith(...)",
      },
    ],
    [
      "endsWith",
      {
        category: "string",
        replacement: "String.endsWith",
        pipeline: "|> String.endsWith(...)",
      },
    ],
    [
      "split",
      {
        category: "string",
        replacement: "String.split",
        pipeline: "|> String.split(...)",
      },
    ],
    [
      "replace",
      {
        category: "string",
        replacement: "String.replace",
        pipeline: "|> String.replace(...)",
      },
    ],
    [
      "replaceAll",
      {
        category: "string",
        replacement: "String.replaceAll",
        pipeline: "|> String.replaceAll(...)",
      },
    ],
    [
      "padStart",
      {
        category: "string",
        replacement: "String.padStart",
        pipeline: "|> String.padStart(...)",
      },
    ],
    [
      "padEnd",
      {
        category: "string",
        replacement: "String.padEnd",
        pipeline: "|> String.padEnd(...)",
      },
    ],
    [
      "repeat",
      {
        category: "string",
        replacement: "String.repeat",
        pipeline: "|> String.repeat(...)",
      },
    ],
    [
      "add",
      {
        category: "collection",
        replacement: "HashSet.add",
        pipeline: "|> HashSet.add(...)",
      },
    ],
    [
      "clear",
      {
        category: "collection",
        replacement: "HashMap.empty() / HashSet.empty()",
        pipeline: "HashMap.empty()",
      },
    ],
    [
      "delete",
      {
        category: "collection",
        replacement: "HashMap.remove / Record.remove",
        pipeline: "|> HashMap.remove(...)",
      },
    ],
    [
      "set",
      {
        category: "collection",
        replacement: "HashMap.set / Record.set",
        pipeline: "|> HashMap.set(...)",
      },
    ],
    [
      "setFullYear",
      {
        category: "date",
        replacement: "DateTime.*",
        pipeline: "|> DateTime.*",
      },
    ],
    [
      "setMonth",
      {
        category: "date",
        replacement: "DateTime.*",
        pipeline: "|> DateTime.*",
      },
    ],
    [
      "setDate",
      {
        category: "date",
        replacement: "DateTime.*",
        pipeline: "|> DateTime.*",
      },
    ],
    [
      "setHours",
      {
        category: "date",
        replacement: "DateTime.*",
        pipeline: "|> DateTime.*",
      },
    ],
    [
      "setMinutes",
      {
        category: "date",
        replacement: "DateTime.*",
        pipeline: "|> DateTime.*",
      },
    ],
    [
      "setSeconds",
      {
        category: "date",
        replacement: "DateTime.*",
        pipeline: "|> DateTime.*",
      },
    ],
    [
      "setTime",
      {
        category: "date",
        replacement: "DateTime.*",
        pipeline: "|> DateTime.*",
      },
    ],
    [
      "setMilliseconds",
      {
        category: "date",
        replacement: "DateTime.*",
        pipeline: "|> DateTime.*",
      },
    ],
  ]),
  hn = new Map([
    ["keys", "Record.keys(...)"],
    ["values", "Record.values(...)"],
    ["entries", "Record.toEntries(...)"],
    ["fromEntries", "Record.fromEntries(...)"],
    ["assign", "Record.union(...) or object spread '{ ...a, ...b }'"],
    [
      "freeze",
      "plain record literals '{ ... }' (FunkScript records are already immutable)",
    ],
    ["hasOwn", "Record.has(...)"],
  ]),
  gn = new Set(["Date"]),
  xi = new Set(["Number", "String", "Boolean", "Array"]);
var va = new Set([...fe.String, "lines"]),
  En = new Set([
    "isGreaterThan",
    "isGreaterThanOrEqualTo",
    "isLessThan",
    "isLessThanOrEqualTo",
    "greaterThan",
    "greaterThanOrEqualTo",
    "lessThan",
    "lessThanOrEqualTo",
    "between",
    "increment",
    "decrement",
  ]),
  ie = {
    lessThan: "isLessThan",
    lessThanOrEqualTo: "isLessThanOrEqualTo",
    greaterThan: "isGreaterThan",
    greaterThanOrEqualTo: "isGreaterThanOrEqualTo",
    between: "between",
    isLessThan: "isLessThan",
    isLessThanOrEqualTo: "isLessThanOrEqualTo",
    isGreaterThan: "isGreaterThan",
    isGreaterThanOrEqualTo: "isGreaterThanOrEqualTo",
  },
  yn = new Set(["seconds", "millis", "minutes", "hours", "days"]),
  Ve = new Set(["pick", "omit"]),
  Ie = new Set([
    "slug",
    "camelCase",
    "snakeCase",
    "kebabCase",
    "pascalCase",
    "constantCase",
    "capitalize",
    "lowerCase",
    "upperCase",
    "deburr",
    "words",
  ]),
  ve = new Set(["clamp", "round", "inRange"]),
  Ge = new Set(["sum", "mean", "median"]),
  Et = new Set(["debounce", "throttle"]),
  Wi = new Set([...ve, ...Et]),
  ke = new Set([...Ie, ...ve, ...Ge, ...Et]);
function kn(t, e) {
  return t === "lines"
    ? "linesIterator"
    : t === "decode"
      ? "decodeUnknown"
      : (e === "Number" || e === "DateTime") && t in ie
        ? ie[t]
        : t;
}
function ns(t) {
  if (t.kind === "Identifier") return t.name;
  if (t.kind === "CallExpression" && t.callee.kind === "Identifier")
    return t.callee.name;
}
var Q = class extends Error {
  constructor(n, i) {
    super(n);
    this.span = i;
    this.name = "PipelineResolutionError";
  }
  span;
};
function Tn(t, e) {
  return Ie.has(t)
    ? e === "String"
    : ve.has(t)
      ? e === "Number"
      : Ge.has(t)
        ? e === "Array"
        : Et.has(t)
          ? e === "Function"
          : !1;
}
function Ji(t) {
  return (
    t in fe ||
    t === "Number" ||
    t === "Duration" ||
    t === "Struct" ||
    t === "DateTime" ||
    t === "Boolean"
  );
}
var gt = class {
  constructor(e) {
    this.context = e;
  }
  context;
  getStageCompanion(e, n) {
    let i = this.context.pipelineCompanions?.stageInputCompanions?.get(
      e.span.start.offset,
    );
    return i !== void 0 ? (i === "Unknown" ? void 0 : i) : n;
  }
  applyEsToolkitStage(e, n) {
    if ((this.context.esToolkitImports.add(n), e.kind === "CallExpression")) {
      if (e.args.length === 0) return e.callee;
      if (Wi.has(n) && !this.hasPlaceholder(e))
        return {
          ...e,
          args: [{ kind: "Placeholder", span: e.span }, ...e.args],
        };
    }
    return e;
  }
  inferPipelineCompanion(e) {
    let n = this.context.pipelineCompanions?.get(e.span.start.offset);
    if (n) return n;
    if (e.kind === "ArrayExpression") return "Array";
    if (e.kind === "StringLiteral" || e.kind === "TemplateLiteral")
      return "String";
    if (e.kind === "NumberLiteral") return "Number";
    if (e.kind === "BooleanLiteral") return "Boolean";
    if (e.kind === "RecordExpression") return "Record";
    if (e.kind === "FunctionExpression") return "Function";
    if (e.kind === "EffectBlockExpression" || e.kind === "JsExpression")
      return "Effect";
    if (e.kind === "Identifier") {
      let r = this.context.bindings.get(e.name);
      if (r?.typeAnnotation) {
        if (r.typeAnnotation.kind === "EffectTypeNode") return "Effect";
        if (r.typeAnnotation.kind === "ArrayTypeNode") return "Array";
        if (r.typeAnnotation.kind === "RecordTypeNode") return "Record";
        if (r.typeAnnotation.kind === "FunctionTypeNode") return "Function";
        if (r.typeAnnotation.kind === "TypeReferenceNode") {
          let s = r.typeAnnotation.name.name;
          if (Ji(s)) return s;
        }
      }
      if (r && r.init !== e) return this.inferPipelineCompanion(r.init);
    }
    let i = e.kind === "CallExpression" ? e.callee : e;
    if (i.kind === "MemberExpression" && i.object.kind === "UpperIdentifier") {
      let r = i.object.name;
      if (Ji(r)) return r;
    }
  }
  hasPlaceholder(e) {
    switch (e.kind) {
      case "Placeholder":
        return !0;
      case "BinaryExpression":
        return this.hasPlaceholder(e.left) || this.hasPlaceholder(e.right);
      case "UnaryExpression":
        return this.hasPlaceholder(e.argument);
      case "CallExpression":
        return (
          this.hasPlaceholder(e.callee) ||
          e.args.some((n) => this.hasPlaceholder(n))
        );
      case "ServiceLayerExpression":
        return (
          e.implementation.kind === "RecordExpression" &&
          this.hasPlaceholder(e.implementation)
        );
      case "MemberExpression":
        return this.hasPlaceholder(e.object);
      case "IndexExpression":
        return this.hasPlaceholder(e.object) || this.hasPlaceholder(e.index);
      case "RecordExpression":
        return e.entries.some((n) =>
          n.kind === "SpreadEntry"
            ? this.hasPlaceholder(n.argument)
            : n.kind === "FieldEntry"
              ? this.hasPlaceholder(n.value)
              : n.kind === "DotPathEntry"
                ? this.hasPlaceholder(n.value)
                : !1,
        );
      case "ArrayExpression":
        return e.elements.some((n) => this.hasPlaceholder(n));
      case "PipelineExpression":
        return this.hasPlaceholder(e.left) || this.hasPlaceholder(e.right);
      case "JsExpression":
        return this.hasPlaceholder(e.expression);
      case "SpreadElement":
        return this.hasPlaceholder(e.argument);
      case "TemplateLiteral":
        return e.parts.some(
          (n) =>
            n.kind === "StringInterpolationPart" &&
            this.hasPlaceholder(n.expression),
        );
      case "TaggedTemplateExpression":
        return (
          this.hasPlaceholder(e.tag) ||
          e.template.parts.some(
            (n) =>
              n.kind === "StringInterpolationPart" &&
              this.hasPlaceholder(n.expression),
          )
        );
      default:
        return !1;
    }
  }
  resolvePipelineStage(e, n) {
    if (e.kind === "Identifier" && e.name === "js")
      throw new Q(
        "The |> js pipeline alias was removed; use |> runPromise instead.",
        e.span,
      );
    let i =
        e.kind === "Identifier" &&
        (e.name === "runPromise" || e.name === "runSync"),
      r =
        e.kind === "CallExpression" &&
        e.callee.kind === "Identifier" &&
        (e.callee.name === "runPromise" || e.callee.name === "runSync") &&
        e.args.length === 0;
    if (i || r) {
      let a = e.kind === "Identifier" ? e.name : e.callee.name;
      return (
        this.context.effectImports.add("Effect"),
        {
          kind: "MemberExpression",
          object: { kind: "UpperIdentifier", name: "Effect", span: e.span },
          property: { kind: "Identifier", name: a, span: e.span },
          span: e.span,
        }
      );
    }
    if (
      e.kind === "CallExpression" &&
      ((e.callee.kind === "Identifier" && e.callee.name === "retry") ||
        (e.callee.kind === "MemberExpression" &&
          e.callee.object.kind === "UpperIdentifier" &&
          e.callee.object.name === "Effect" &&
          e.callee.property.name === "retry")) &&
      e.kind === "CallExpression" &&
      e.args.length === 1 &&
      e.args[0].kind === "RecordExpression"
    ) {
      let a = e.args[0],
        c,
        p,
        u,
        d = [];
      for (let l of a.entries)
        l.kind === "FieldEntry"
          ? l.key.name === "backoff"
            ? (c = l.value)
            : l.key.name === "max" || l.key.name === "times"
              ? (p = l.value)
              : l.key.name === "jitter"
                ? (u = l.value)
                : d.push(l)
          : d.push(l);
      if (c) {
        (this.context.effectImports.add("Effect"),
          this.context.effectImports.add("Schedule"));
        let l = u?.kind === "BooleanLiteral" && u.value === !1,
          m = {
            kind: "CallExpression",
            callee: {
              kind: "MemberExpression",
              object: {
                kind: "UpperIdentifier",
                name: "Schedule",
                span: e.span,
              },
              property: {
                kind: "Identifier",
                name: "exponential",
                span: e.span,
              },
              span: e.span,
            },
            args: [c],
            span: e.span,
          };
        l ||
          (m = {
            kind: "CallExpression",
            callee: {
              kind: "MemberExpression",
              object: {
                kind: "UpperIdentifier",
                name: "Schedule",
                span: e.span,
              },
              property: { kind: "Identifier", name: "jittered", span: e.span },
              span: e.span,
            },
            args: [m],
            span: e.span,
          });
        let f = [
          {
            kind: "FieldEntry",
            key: { kind: "Identifier", name: "schedule", span: e.span },
            value: m,
            span: e.span,
          },
          ...(p
            ? [
                {
                  kind: "FieldEntry",
                  key: { kind: "Identifier", name: "times", span: e.span },
                  value: p,
                  span: e.span,
                },
              ]
            : []),
          ...d,
        ];
        return {
          kind: "CallExpression",
          callee: {
            kind: "MemberExpression",
            object: { kind: "UpperIdentifier", name: "Effect", span: e.span },
            property: { kind: "Identifier", name: "retry", span: e.span },
            span: e.span,
          },
          args: [{ kind: "RecordExpression", entries: f, span: e.span }],
          span: e.span,
        };
      }
    }
    let o = this.getStageCompanion(e, n);
    if (e.kind === "CallExpression" && e.callee.kind === "Identifier") {
      let a = e.callee.name;
      if (
        a === "decodeJson" ||
        a === "decodeJsonSync" ||
        a === "encodeJson" ||
        a === "encodeJsonSync"
      )
        return e;
      if (!this.context.isUserBinding(a)) {
        if (Tn(a, o)) return this.applyEsToolkitStage(e, a);
        let c = this.getCompanionModule(a, o);
        if (c)
          return (
            this.context.effectImports.add(c),
            c === "Schema" &&
              a === "decode" &&
              this.context.requireDecodeUnknown(),
            {
              ...e,
              args:
                c === "Struct" && Ve.has(a)
                  ? [
                      {
                        kind: "ArrayExpression",
                        elements: e.args,
                        span: e.span,
                      },
                    ]
                  : e.args,
              callee: {
                kind: "MemberExpression",
                object: {
                  kind: "UpperIdentifier",
                  name: c,
                  span: e.callee.span,
                },
                property: { ...e.callee, name: kn(a, c) },
                span: e.callee.span,
              },
            }
          );
      }
      if (
        this.context.isUserBinding(a) &&
        !this.context.bindings.has(a) &&
        ke.has(a)
      )
        return this.applyEsToolkitStage(e, a);
    }
    if (e.kind === "CallExpression" && e.callee.kind === "MemberExpression") {
      let a = e.callee.object,
        c = e.callee.property;
      if (a.kind === "UpperIdentifier") {
        if (a.name === "Math" && ve.has(c.name))
          return (
            this.context.esToolkitImports.add(c.name),
            e.args.length === 0
              ? c
              : this.hasPlaceholder(e)
                ? { ...e, callee: c }
                : {
                    ...e,
                    callee: c,
                    args: [{ kind: "Placeholder", span: e.span }, ...e.args],
                  }
          );
        if (a.name === "String" && Ie.has(c.name))
          return (
            this.context.esToolkitImports.add(c.name),
            e.args.length === 0 ? c : { ...e, callee: c }
          );
        let p = a.name;
        if (this.isCompanionOperation(p, c.name)) {
          if (
            (this.context.effectImports.add(p),
            p === "Schema" && c.name === "decode")
          )
            return (
              this.context.requireDecodeUnknown(),
              {
                ...e,
                callee: {
                  ...e.callee,
                  property: { ...c, name: "decodeUnknown" },
                },
              }
            );
          if (
            p === "Struct" &&
            Ve.has(c.name) &&
            !(e.args.length === 1 && e.args[0].kind === "ArrayExpression")
          )
            return {
              ...e,
              args: [
                {
                  kind: "ArrayExpression",
                  elements: e.args,
                  span:
                    e.args.length > 0
                      ? {
                          start: e.args[0].span.start,
                          end: e.args[e.args.length - 1].span.end,
                        }
                      : e.span,
                },
              ],
            };
        }
      }
    }
    if (e.kind === "Identifier") {
      let a = e.name;
      if (!this.context.isUserBinding(a)) {
        if (Tn(a, o)) return this.applyEsToolkitStage(e, a);
        let c = this.getCompanionModule(a, o);
        if (c)
          return (
            this.context.effectImports.add(c),
            {
              kind: "MemberExpression",
              object: { kind: "UpperIdentifier", name: c, span: e.span },
              property: { ...e, name: a === "lines" ? "linesIterator" : a },
              span: e.span,
            }
          );
      }
      if (
        this.context.isUserBinding(a) &&
        !this.context.bindings.has(a) &&
        ke.has(a)
      )
        return this.applyEsToolkitStage(e, a);
    }
    if (e.kind === "MemberExpression" && e.object.kind === "UpperIdentifier") {
      if (e.object.name === "String" && Ie.has(e.property.name))
        return (this.context.esToolkitImports.add(e.property.name), e.property);
      if (
        e.object.name === "Math" &&
        (ve.has(e.property.name) || Ge.has(e.property.name))
      )
        return (this.context.esToolkitImports.add(e.property.name), e.property);
    }
    return e;
  }
  getCompanionModule(e, n) {
    if (Ve.has(e)) return n === "Struct" || n === "Record" ? "Struct" : void 0;
    if (yn.has(e)) return n === "Number" ? "Duration" : void 0;
    if (n && this.isCompanionOperation(n, e)) return n;
    if (En.has(e) || e in ie || ke.has(e)) return;
    let i = fn(e).filter(
      (r) => r !== "Schema" || e === "decode" || n === "Schema",
    );
    if (n && i.includes(n)) return n;
    if (i.length === 1) return i[0];
    i.length > 1;
  }
  isCompanionOperation(e, n) {
    return e === "Number"
      ? En.has(n)
      : e === "Duration"
        ? yn.has(n)
        : e === "Struct"
          ? Ve.has(n)
          : e === "Boolean" || e === "Function"
            ? !1
            : e === "DateTime" && n in ie
              ? !0
              : (fe[e]?.includes(n) ?? !1);
  }
  assertPipelineStageIsNotAmbiguous(e, n) {
    if (this.context.allowAmbiguousPipeline) return;
    let i = ns(e);
    if (
      !i ||
      i === "js" ||
      i === "runPromise" ||
      i === "runSync" ||
      i === "decodeJson" ||
      i === "decodeJsonSync" ||
      i === "encodeJson" ||
      i === "encodeJsonSync" ||
      (i === "retry" &&
        e.kind === "CallExpression" &&
        e.args.length === 1 &&
        e.args[0].kind === "RecordExpression") ||
      this.context.isUserBinding(i)
    )
      return;
    let r = this.getStageCompanion(e, n);
    if (Ve.has(i)) {
      if (r !== "Struct" && r !== "Record")
        throw new Q(
          `${i} requires a proven record or Struct receiver type; write Struct.${i}(...) explicitly or type the receiver.`,
          e.span,
        );
      return;
    }
    if (yn.has(i)) {
      if (r !== "Number")
        throw new Q(
          `${i} requires a proven Number receiver type; write Duration.${i}(...) explicitly or type the receiver.`,
          e.span,
        );
      return;
    }
    if (En.has(i) || i in ie) {
      if (r === "Number" || (r === "DateTime" && i in ie)) return;
      if (i in ie) {
        let o = kn(i, "Number"),
          a = kn(i, "DateTime");
        throw new Q(
          `${i} is ambiguous for this pipeline; write Number.${o}(...) or DateTime.${a}(...)`,
          e.span,
        );
      }
      throw new Q(
        `${i} requires a proven Number receiver type; write Number.${i}(...) explicitly or type the receiver.`,
        e.span,
      );
    }
    if (ke.has(i)) {
      if (
        Tn(i, r) ||
        (i === "clamp" && r === "DateTime") ||
        ((i === "debounce" || i === "throttle") && r === "Stream")
      )
        return;
      if (i === "clamp")
        throw new Q(
          `${i} is ambiguous for this pipeline; write Math.clamp(...) or DateTime.clamp(...)`,
          e.span,
        );
      if (i === "debounce" || i === "throttle")
        throw new Q(
          `${i} is ambiguous for this pipeline; write Stream.${i}(...) or type the receiver as a function`,
          e.span,
        );
      let o = Ie.has(i) ? "String" : Ge.has(i) ? "Array" : "Number";
      throw new Q(
        `${i} requires a proven ${o} receiver type; type the receiver or qualify explicitly.`,
        e.span,
      );
    }
    if (r) return;
    let s = fn(i);
    if (s.length > 1)
      throw new Q(
        `${i} is ambiguous for this pipeline; write ${s.map((o) => `${o}.${i}(...)`).join(" or ")}`,
        e.span,
      );
  }
};
function Vi(t) {
  let e = "";
  return (
    t.referenceEquality &&
      (e += `const referenceEquals = <T extends object>(left: T, right: T): boolean => left === right;
`),
    t.decodeUnknown &&
      (e += `declare module "effect" {
  namespace Schema {
    export const decodeUnknown: typeof Schema.decodeUnknownEffect;
  }
}
`),
    e
  );
}
function Gi(t) {
  let e = [];
  return (
    t.fromNullishOrElse && e.push("fromNullishOrElse"),
    t.fromNullishOr && e.push("fromNullishOr"),
    t.optionTry && e.push("optionTry"),
    e.sort()
  );
}
var Ce = {
    String: "string",
    Number: "number",
    Boolean: "boolean",
    Void: "void",
    Unknown: "unknown",
    Never: "never",
  },
  is = new Set([
    "Option",
    "Duration",
    "Result",
    "Effect",
    "Config",
    "Queue",
    "Ref",
    "Fiber",
    "Scope",
    "Stream",
    "Chunk",
    "HashMap",
    "HashSet",
    "Cause",
    "Exit",
    "Brand",
  ]),
  Te = new Set([
    "Array",
    "BigDecimal",
    "BigInt",
    "Boolean",
    "Brand",
    "Cache",
    "Cause",
    "Chunk",
    "Clock",
    "Config",
    "ConfigProvider",
    "Console",
    "Context",
    "Cron",
    "Data",
    "DateTime",
    "Deferred",
    "Duration",
    "Effect",
    "Equal",
    "Exit",
    "Fiber",
    "FiberMap",
    "FiberSet",
    "HashMap",
    "HashSet",
    "Layer",
    "LogLevel",
    "Logger",
    "Match",
    "Metric",
    "Number",
    "Option",
    "Order",
    "PubSub",
    "Queue",
    "Random",
    "Record",
    "Redacted",
    "Ref",
    "Result",
    "Runtime",
    "Schedule",
    "Schema",
    "Scope",
    "Secret",
    "Sink",
    "Stream",
    "String",
    "Struct",
    "SubscriptionRef",
    "SynchronizedRef",
    "TArray",
    "TDeferred",
    "TMap",
    "TQueue",
    "TRef",
    "TReentrantLock",
    "TSemaphore",
    "TSet",
    "Take",
    "TestClock",
    "TestContext",
    "Tracer",
    "Tuple",
  ]);
function U(t) {
  return /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(t)
    ? t
    : JSON.stringify(t);
}
function Xi(t, e, n = !1) {
  if (!e || e.length === 0) return "";
  let i = e.map((s) =>
      s.constraint
        ? `${s.name.name} extends ${t.emitTypeNode(s.constraint)}`
        : s.name.name,
    ),
    r = n && e.length === 1 && !e[0].constraint;
  return `<${i.join(", ")}${r ? "," : ""}>`;
}
function Hi(t, e) {
  switch (e.kind) {
    case "QualifiedTypeReferenceNode": {
      let n = e.parts.map((i) => i.name).join(".");
      return e.typeArgs?.length
        ? `${n}<${e.typeArgs.map((i) => t.emitTypeNode(i)).join(", ")}>`
        : n;
    }
    case "TypeReferenceNode": {
      let n = e.name.name;
      if (n === "SchemaInput" && !t.declaredTypeNames.has(n)) {
        let i = e.typeArgs?.[0];
        if (
          e.typeArgs?.length !== 1 ||
          i?.kind !== "TypeReferenceNode" ||
          i.typeArgs?.length
        )
          throw new Error(
            "SchemaInput requires one named schema, for example SchemaInput<User>",
          );
        if (t.recordContracts.has(i.name.name))
          throw new N(
            `${i.name.name} is a compile-time record contract and has no encoded schema input type. Use the contract type directly or validate data with a separate runtime schema.`,
            e.span,
          );
        return `typeof ${i.name.name}.Encoded`;
      }
      if (n === "HtmlProps")
        return `React.ComponentPropsWithoutRef<${e.typeArgs?.[0] ? t.emitTypeNode(e.typeArgs[0]) : '"div"'}>`;
      if (n === "Any")
        throw new N(
          "The 'Any' type is disabled in FunkScript; use 'Unknown' and decode with Schema, or specify a concrete type",
          e.span,
        );
      if (n === "Unit")
        throw new N(
          "The 'Unit' type has been unified to 'Void' in FunkScript; use 'Void' instead",
          e.span,
        );
      if (n === "Null")
        throw new N(
          "The 'Null' type is disabled in FunkScript; model absence using 'Option<T>' instead",
          e.span,
        );
      if (n === "Undefined")
        throw new N(
          "The 'Undefined' type is disabled in FunkScript; model absence using 'Option<T>' instead",
          e.span,
        );
      if (n === "JSNullish") {
        if (!e.typeArgs || e.typeArgs.length !== 1)
          throw new N("JSNullish requires exactly one type argument", e.span);
        let i = t.emitTypeNode(e.typeArgs[0]);
        return `(${e.typeArgs[0].kind === "FunctionTypeNode" ? `(${i})` : i} | null | undefined)`;
      }
      return n === "JSOptional"
        ? e.typeArgs && e.typeArgs.length === 1
          ? `(${t.emitTypeNode(e.typeArgs[0])} | null | undefined)`
          : "unknown"
        : Ce[n]
          ? Ce[n]
          : (n === "Array" && !t.declaredTypeNames.has(n)
              ? (n = "ReadonlyArray")
              : n === "Map" && !t.declaredTypeNames.has(n)
                ? (n = "ReadonlyMap")
                : n === "Set" && !t.declaredTypeNames.has(n)
                  ? (n = "ReadonlySet")
                  : n === "Record" && !t.declaredTypeNames.has(n)
                    ? (t.isUserBinding(n) || t.addEffectImport("Record"),
                      (n = "Record.ReadonlyRecord"))
                    : is.has(n) &&
                      !t.declaredTypeNames.has(n) &&
                      (t.isUserBinding(n) || t.addEffectImport(n),
                      (n = `${n}.${n}`)),
            e.typeArgs && e.typeArgs.length > 0
              ? `${n}<${e.typeArgs.map((i) => t.emitTypeNode(i)).join(", ")}>`
              : n);
    }
    case "FunctionTypeNode": {
      let n = e.params
        .map((i) => {
          let r = i.isRest ? "..." : "",
            s = i.name ? t.emitBindingTarget(i.name) : "_";
          return i.typeAnnotation
            ? `${r}${s}: ${t.emitTypeNode(i.typeAnnotation)}`
            : `${r}${s}`;
        })
        .join(", ");
      return `${t.emitTypeParameters(e.typeParams)}(${n}) => ${t.emitTypeNode(e.returnType)}`;
    }
    case "EffectTypeNode": {
      t.addEffectImport("Effect");
      let n = [t.emitTypeNode(e.success)];
      return (
        (e.error || e.requirements) &&
          n.push(e.error ? t.emitTypeNode(e.error) : "never"),
        e.requirements && n.push(t.emitTypeNode(e.requirements)),
        `Effect.Effect<${n.join(", ")}>`
      );
    }
    case "RecordTypeNode":
      return `{ ${e.fields.map((i) => `readonly ${U(i.name.name)}${i.optional || i.defaultValue ? "?" : ""}: ${t.emitTypeNode(i.typeAnnotation)}`).join("; ")} }`;
    case "ArrayTypeNode":
      return `ReadonlyArray<${t.emitTypeNode(e.elementType)}>`;
    case "UnionTypeNode":
      return e.types.map((n) => t.emitTypeNode(n)).join(" | ");
    case "IntersectionTypeNode":
      return e.types.map((n) => t.emitTypeNode(n)).join(" & ");
    case "LiteralTypeNode":
      return JSON.stringify(e.value);
    case "TypeQueryNode":
      return `typeof ${t.emitExpression(e.expr)}`;
    case "IndexedAccessTypeNode":
      return `${t.emitTypeNode(e.objectType)}[${t.emitTypeNode(e.indexType)}]`;
    case "ParenthesizedTypeNode":
      return `(${t.emitTypeNode(e.typeNode)})`;
    case "TsEscapeTypeNode":
      return e.code;
  }
}
function me(t) {
  return t.kind === "PipelineExpression"
    ? [...me(t.left), ...me(t.right)]
    : [t];
}
function qi(t) {
  let e = [];
  for (let n of t) {
    let i = zi(n);
    i && e.push(i);
  }
  return e;
}
function zi(t) {
  if (t.kind !== "CallExpression") return null;
  let e = t.callee,
    n = !1;
  if (
    ((((e.kind === "UpperIdentifier" || e.kind === "Identifier") &&
      e.name === "Brand") ||
      (e.kind === "MemberExpression" &&
        (e.object.kind === "Identifier" ||
          e.object.kind === "UpperIdentifier") &&
        (e.object.name === "Schema" || e.object.name === "Brand") &&
        e.property.name === "brand")) &&
      (n = !0),
    !n || t.args.length === 0)
  )
    return null;
  let i = t.args[0];
  return i.kind === "StringLiteral"
    ? i.parts.map((r) => (r.kind === "StringRawPart" ? r.value : "")).join("")
    : null;
}
function Ki(t, e) {
  if (e.kind === "Identifier" || e.kind === "UpperIdentifier") {
    let n = e.name;
    return !t.bindings.has(n) && !t.userImportBindings.has(n)
      ? (t.addEffectImport("Schema"), `Schema.${n}`)
      : n;
  }
  if (e.kind === "CallExpression") {
    let n = e.args.map((i) => Ki(t, i)).join(", ");
    if (e.callee.kind === "Identifier" || e.callee.kind === "UpperIdentifier") {
      let i = e.callee.name;
      return !t.bindings.has(i) && !t.userImportBindings.has(i)
        ? (t.addEffectImport("Schema"), `Schema.${i}(${n})`)
        : `${i}(${n})`;
    }
    return e.callee.kind === "MemberExpression"
      ? `${t.emitExpression(e.callee)}(${n})`
      : t.emitExpression(e);
  }
  return e.kind === "PipelineExpression"
    ? (t.addEffectImport("pipe"),
      `pipe(${me(e)
        .map((i) => we(t, i))
        .join(", ")})`)
    : t.emitExpression(e);
}
function we(t, e) {
  let n = zi(e);
  return n !== null
    ? (t.addEffectImport("Schema"), `Schema.brand(${JSON.stringify(n)})`)
    : Ki(t, e);
}
function Xe(t, e) {
  return (
    t.addEffectImport("Schema"),
    `(Schema.Unknown as unknown as Schema.Codec<${t.emitTypeNode(e)}>)`
  );
}
function he(t) {
  if (
    t.kind === "TypeReferenceNode" &&
    t.name.name === "Option" &&
    t.typeArgs?.length === 1
  )
    return t.typeArgs[0];
}
function D(t, e, n = {}) {
  let i = () => n.onUnsupported?.(e) ?? Xe(t, e),
    r = (s) => (n.deferRuntimeReferences ? `Schema.suspend(() => ${s})` : s);
  if (
    e.kind === "QualifiedTypeReferenceNode" ||
    e.kind === "TypeQueryNode" ||
    e.kind === "IndexedAccessTypeNode"
  )
    return i();
  if (e.kind === "ParenthesizedTypeNode") return D(t, e.typeNode, n);
  if ((t.addEffectImport("Schema"), e.kind === "LiteralTypeNode"))
    return `Schema.Literal(${JSON.stringify(e.value)})`;
  if (e.kind === "FunctionTypeNode" || e.kind === "EffectTypeNode") {
    if (n.opaqueUnsupported || n.onUnsupported) return i();
    throw new N(
      "Runtime schema fields cannot validate function or Effect types; use a separate type or an explicit schema",
      e.span,
    );
  }
  if (e.kind === "RecordTypeNode")
    return `Schema.Struct({
${e.fields.map((o) => {
  let a = U(o.name.name),
    c = o.defaultValue ? void 0 : he(o.typeAnnotation);
  if (c) {
    let u = D(t, c, n);
    return `  ${a}: Schema.OptionFromOptionalNullOr(${u}, { onNoneEncoding: "omit" })`;
  }
  let p = D(t, o.typeAnnotation, n);
  return o.defaultValue
    ? (t.addEffectImport("Effect"),
      `  ${a}: ${p}.pipe(Schema.withDecodingDefaultType(Effect.sync(() => ${t.emitExpression(o.defaultValue)})))`)
    : `  ${a}: ${p}`;
}).join(`,
`)}
})`;
  if (e.kind === "ArrayTypeNode")
    return `Schema.Array(${D(t, e.elementType, n)})`;
  if (e.kind === "UnionTypeNode")
    return `Schema.Union([${e.types.map((s) => D(t, s, n)).join(", ")}])`;
  if (e.kind === "TypeReferenceNode") {
    let s = e.name.name;
    if (n.onUnsupported && t.recursiveTaggedUnions.has(s)) return i();
    if (t.activeSchemaParameters?.has(s)) return s;
    if (s === "SchemaInput" && !t.declaredTypeNames.has(s)) {
      if (n.opaqueUnsupported || n.onUnsupported) return i();
      throw new Error(
        "SchemaInput is a static input type, not a runtime schema; use the schema itself for validation",
      );
    }
    if (Ce[s] || s === "Duration") return `Schema.${s}`;
    if (s === "UUID") return "Schema.UUID";
    if (s === "Int") return "Schema.Int";
    if (s === "Option" && e.typeArgs)
      return `Schema.Option(${D(t, e.typeArgs[0], n)})`;
    if ((s === "JSOptional" || s === "JSNullish") && e.typeArgs?.length === 1)
      return `Schema.NullishOr(${D(t, e.typeArgs[0], n)})`;
    if (s === "JSNullish")
      throw new N("JSNullish requires exactly one type argument", e.span);
    if (s === "Array" && e.typeArgs?.length === 1)
      return `Schema.Array(${D(t, e.typeArgs[0], n)})`;
    if (s === "Record" && e.typeArgs?.length === 2)
      return `Schema.Record(${D(t, e.typeArgs[0], n)}, ${D(t, e.typeArgs[1], n)})`;
    let o =
      t.genericDataSchemas.get(s) ??
      t.options.importedGenericDataSchemas?.get(s);
    if (o !== void 0) {
      if (e.typeArgs?.length !== o)
        throw new N(
          `Generic data schema '${s}' requires ${o} schema argument(s).`,
          e.span,
        );
      let a = `${s}(${e.typeArgs.map((c) => Qi(t, c, t.options.importedGenericDataSchemas?.has(s) === !0, n.onUnsupported)).join(", ")})`;
      return t.genericDataSchemas.has(s) ? r(a) : a;
    }
    if (t.runtimeSchemaNames.has(s)) return r(s);
    if (t.options.importedSchemas?.has(s))
      return t.options.importedSchemas.get(s);
    if (t.userImportBindings.has(s)) {
      if (e.typeArgs?.length)
        throw new N(
          `Cannot derive a runtime schema for imported generic '${s}' here. Instantiate its schema factory explicitly.`,
          e.span,
        );
      return s;
    }
    if (t.recordContracts.has(s)) {
      let a = t.recordContracts.get(s);
      return D(t, a, n);
    }
    if (e.typeArgs?.length)
      throw new N(
        `Cannot derive a runtime schema for generic '${s}' here. Provide a concrete runtime schema explicitly.`,
        e.span,
      );
    return i();
  }
  return n.onUnsupported ? n.onUnsupported(e) : t.emitTypeNode(e);
}
function Qi(t, e, n = !1, i) {
  let r = (s, o = n) => Qi(t, s, o, i);
  if (e.kind === "ParenthesizedTypeNode") return r(e.typeNode);
  if (e.kind === "LiteralTypeNode")
    return `Schema.Literal(${JSON.stringify(e.value)})`;
  if (e.kind === "RecordTypeNode" || e.kind === "UnionTypeNode")
    return D(t, e, { onUnsupported: i });
  if (e.kind === "TypeReferenceNode") {
    let s = e.name.name;
    if (t.activeSchemaParameters?.has(s) && !e.typeArgs?.length) return s;
    if (
      ["String", "Number", "Boolean"].includes(s) &&
      !e.typeArgs?.length &&
      !t.declaredTypeNames.has(s)
    )
      return D(t, e);
    if (s === "Option" && e.typeArgs?.length === 1)
      return `Schema.Option(${r(e.typeArgs[0])})`;
    if (s === "Array" && e.typeArgs?.length === 1)
      return `Schema.Array(${r(e.typeArgs[0])})`;
    if (s === "Record" && e.typeArgs?.length === 2)
      return `Schema.Record(${r(e.typeArgs[0])}, ${r(e.typeArgs[1])})`;
    let o =
      t.genericDataSchemas.get(s) ??
      t.options.importedGenericDataSchemas?.get(s);
    if (o !== void 0 && e.typeArgs?.length === o)
      return `${s}(${e.typeArgs.map((a) => r(a, n || t.options.importedGenericDataSchemas?.has(s) === !0)).join(", ")})`;
    if (
      !e.typeArgs?.length &&
      (t.runtimeSchemaNames.has(s) ||
        t.recordContracts.has(s) ||
        (t.userImportBindings.has(s) &&
          (!n || t.options.importedDataSchemas?.has(s))))
    )
      return D(t, e, { onUnsupported: i });
  }
  if (i) return i(e);
  throw new N(
    "Generic data schema arguments must name a runtime data schema or supported primitive; compile-time contracts and unknown types cannot validate data.",
    e.span,
  );
}
function yt(t, e) {
  let n = D(t, e.typeAnnotation);
  if (!e.refinement) return n;
  let i = me(e.refinement).map((r) => we(t, r));
  return `${n}.pipe(${i.join(", ")})`;
}
function Yi(t, e, n) {
  if (e.body.kind !== "RecordSchema" || e.typeParams?.length) return "";
  let i = (d) =>
      d?.kind === "TypeReferenceNode" &&
      !d.typeArgs?.length &&
      ["String", "Number", "Boolean"].includes(d.name.name) &&
      !t.declaredTypeNames.has(d.name.name),
    r = (d) =>
      !!d &&
      d.kind === "TypeReferenceNode" &&
      ((!d.typeArgs?.length &&
        (i(d) ||
          t.identityRecordSchemas.has(d.name.name) ||
          t.checkedTaggedSchemas.has(d.name.name) ||
          t.options.importedIdentitySchemas?.has(d.name.name) === !0)) ||
        (d.name.name === "Option" &&
          d.typeArgs?.length === 1 &&
          r(d.typeArgs[0]))),
    s = e.body.fields,
    o = s.some(
      (d) =>
        d.typeAnnotation.kind === "FunctionTypeNode" &&
        d.typeAnnotation.returnType.kind === "EffectTypeNode",
    );
  if (!s.some((d) => d.typeAnnotation.kind === "FunctionTypeNode")) return "";
  for (let d of s) {
    if (d.defaultValue || d.name.name === "__proto__") return "";
    let l = d.typeAnnotation;
    if (l.kind === "FunctionTypeNode") {
      if (
        l.typeParams?.length ||
        l.params.some((m) => m.isRest || !r(m.typeAnnotation))
      )
        return "";
      if (l.returnType.kind === "EffectTypeNode") {
        if (!r(l.returnType.success)) return "";
      } else if (
        o ||
        !(
          i(l.returnType) ||
          (l.returnType.kind === "TypeReferenceNode" &&
            l.returnType.name.name === "Void" &&
            !l.returnType.typeArgs?.length &&
            !t.declaredTypeNames.has("Void"))
        )
      )
        return "";
    } else if (!r(l)) return "";
  }
  let a = `${e.id.name}DecodeChecked`;
  if (
    t.bindings.has(a) ||
    t.declaredTypeNames.has(a) ||
    t.userImportBindings.has(a)
  )
    return "";
  if (o) {
    let d = `${e.id.name}Checked`;
    if (
      t.declaredTypeNames.has(d) ||
      t.bindings.has(d) ||
      t.userImportBindings.has(d)
    )
      return "";
  }
  (t.addEffectImport("Schema"), (t.needsCheckedRecordDecoder = !0));
  let c = (d) => {
      if (d.kind === "TypeReferenceNode") {
        let l = t.checkedTaggedSchemas.get(d.name.name);
        if (l) {
          let m = l.variants
            .map((f) => {
              let h = [
                `($value as { readonly _tag?: unknown })._tag === ${JSON.stringify(f.name.name)}`,
              ];
              for (let g of f.fields) {
                let E = g.typeAnnotation.name.name,
                  k = `($value as { readonly [key: string]: unknown })[${JSON.stringify(g.name.name)}]`;
                t.identityRecordSchemas.has(E) ||
                t.options.importedIdentitySchemas?.has(E)
                  ? h.push(`Schema.is(${E})(${k})`)
                  : h.push(
                      `typeof ${k} === ${JSON.stringify(E.toLowerCase())}`,
                    );
              }
              return `(${h.join(" && ")})`;
            })
            .join(" || ");
          return `Schema.declare(($value: unknown): $value is ${t.emitTypeNode(d)} => typeof $value === "object" && $value !== null && !globalThis.Array.isArray($value) && (${m}))`;
        }
        if (t.options.importedIdentitySchemas?.has(d.name.name))
          return d.name.name;
      }
      return D(t, d);
    },
    p = s
      .filter((d) => d.typeAnnotation.kind !== "FunctionTypeNode")
      .map((d) => {
        let l = he(d.typeAnnotation);
        return l
          ? `${U(d.name.name)}: Schema.OptionFromOptionalNullOr(${c(l)}, { onNoneEncoding: "omit" })`
          : `${U(d.name.name)}: ${c(d.typeAnnotation)}`;
      })
      .join(", "),
    u = s
      .filter((d) => d.typeAnnotation.kind === "FunctionTypeNode")
      .map((d) => {
        let l = d.typeAnnotation,
          m = l.params.map((f) => c(f.typeAnnotation)).join(", ");
        if (l.returnType.kind === "EffectTypeNode") {
          t.checkedCallbackKinds.add("effect");
          let f = `${e.id.name}[${JSON.stringify(d.name.name)}]`;
          return `${U(d.name.name)}: ($value: unknown) => $funkscriptCheckedEffect($value as ${f}, Schema.Tuple([${m}]), ${c(l.returnType.success)})`;
        }
        return l.returnType.kind === "TypeReferenceNode" &&
          l.returnType.name.name === "Void"
          ? (t.checkedCallbackKinds.add("void"),
            `${U(d.name.name)}: ($value: unknown) => $funkscriptCheckedSyncVoid($value, Schema.Tuple([${m}]), ${l.params.length})`)
          : (t.checkedCallbackKinds.add("sync"),
            `${U(d.name.name)}: ($value: unknown) => $funkscriptCheckedSync($value, Schema.Tuple([${m}]), ${D(t, l.returnType)})`);
      })
      .join(", ");
  if (o) {
    let d = s.filter((h) => h.typeAnnotation.kind === "FunctionTypeNode"),
      l = d.map((h) => JSON.stringify(h.name.name)).join(" | "),
      m = d
        .map((h) => {
          let g = h.typeAnnotation,
            E = g.returnType,
            k = g.params
              .map(
                (T) =>
                  `${t.emitBindingTarget(T.name)}: ${t.emitTypeNode(T.typeAnnotation)}`,
              )
              .join(", "),
            S = E.error ? t.emitTypeNode(E.error) : "never",
            $ = E.requirements ? t.emitTypeNode(E.requirements) : "never";
          return (
            t.addEffectImport("Effect"),
            `${U(h.name.name)}: (${k}) => Effect.Effect<${t.emitTypeNode(E.success)}, ${S} | $funkscriptCallbackBoundaryError, ${$}>`
          );
        })
        .join("; "),
      f = `${e.id.name}Checked`;
    return `
${n}type ${f} = Omit<${e.id.name}, ${l}> & { ${m} };
${n}const ${a} = ($input: ${e.id.name}): ${f} => $funkscriptDecodeCheckedRecord($input, Schema.Struct({ ${p} }), { ${u} });`;
  }
  return `
${n}const ${a} = ($input: unknown): ${e.id.name} => $funkscriptDecodeCheckedRecord($input, Schema.Struct({ ${p} }), { ${u} }, [] as const);`;
}
var rs = new Set([
  "Schema",
  "String",
  "Number",
  "Boolean",
  "Array",
  "Option",
  "Record",
]);
function kt(t) {
  if (!t.typeParams?.length) return !1;
  let e = new Set();
  for (let n of t.typeParams) {
    let i = n.name.name;
    if (e.has(i) || n.constraint || i === t.id.name || rs.has(i)) return !1;
    e.add(i);
  }
  return !0;
}
function Sn(t, e) {
  let n = e
      .map(
        (s) =>
          `${s} extends Schema.Constraint & { readonly "~type.optionality": "required"; readonly "~type.mutability": "readonly" }`,
      )
      .join(", "),
    i = e.map((s) => `${s}: ${s}`).join(", "),
    r = e.map(
      (s) =>
        `  if (!Schema.isSchema(${s}) || $funkscriptSchemaAST.isOptional($funkscriptSchemaAST.toType(${s}.ast)) || $funkscriptSchemaAST.toType(${s}.ast).context?.isMutable) throw new TypeError(${JSON.stringify(`${t} requires a schema without optional-key or mutable-key modifiers for ${s}`)});`,
    ).join(`
`);
  return {
    typeParams: `<${n}${e.length === 1 ? "," : ""}>`,
    values: i,
    checks: r,
  };
}
function $n(t, e, n) {
  return e.map((i) => {
    let r = i.fields
      .map(
        (s) =>
          `${U(s.name.name)}: ${D(t, s.typeAnnotation, { opaqueUnsupported: !0, deferRuntimeReferences: !0 })}`,
      )
      .join(", ");
    return `${n}${U(i.name.name)}: ${r ? `{ ${r} }` : "{}"}`;
  }).join(`,
`);
}
function bn(t, e, n) {
  if (
    (e.body.kind !== "RecordSchema" &&
      e.body.kind !== "StructuralUnionSchema") ||
    !e.typeParams?.length
  )
    throw new Error("Expected a generic record or union schema");
  let i = e.typeParams.map((p) => p.name.name),
    r = new Set(i);
  if (
    t.unsafeSchemaBinding ||
    t.declaredTypeNames.has("Schema") ||
    t.bindings.has("Schema")
  )
    throw new N(
      "Generic data schemas require 'Schema' to refer to Effect Schema; rename the conflicting declaration or import.",
      e.span,
    );
  if (!kt(e))
    throw new N(
      "Generic data schemas require distinct, unconstrained type parameters that do not shadow built-in schema names.",
      e.span,
    );
  let s = (p, u) => {
    if (u.has(p)) return !1;
    let d = t.genericSchemaDeclarations.get(p);
    if (
      !d ||
      (d.body.kind !== "RecordSchema" &&
        d.body.kind !== "StructuralUnionSchema")
    )
      return !0;
    let l = new Set(u).add(p),
      m = new Set(d.typeParams?.map((h) => h.name.name)),
      f = (h) =>
        h.kind === "ParenthesizedTypeNode"
          ? f(h.typeNode)
          : h.kind === "ArrayTypeNode"
            ? f(h.elementType)
            : h.kind === "UnionTypeNode"
              ? h.types.every(f)
              : h.kind === "RecordTypeNode"
                ? h.fields.every((g) => f(g.typeAnnotation))
                : h.kind !== "TypeReferenceNode"
                  ? !0
                  : (m.has(h.name.name) ||
                      !t.genericSchemaDeclarations.has(h.name.name) ||
                      s(h.name.name, l)) &&
                    (h.typeArgs?.every(f) ?? !0);
    return d.body.kind === "RecordSchema"
      ? d.body.fields.every((h) => f(h.typeAnnotation))
      : d.body.members.every(f);
  };
  if (!s(e.id.name, new Set()))
    throw new N(
      `Generic data schema '${e.id.name}' cannot use recursive generic schema factories.`,
      e.span,
    );
  let o = (p) => {
      if (p.kind === "ParenthesizedTypeNode") return o(p.typeNode);
      if (p.kind !== "TypeReferenceNode") return !1;
      let u = p.name.name;
      if (r.has(u)) return !p.typeArgs?.length;
      if (["String", "Number", "Boolean"].includes(u))
        return !p.typeArgs?.length && !t.declaredTypeNames.has(u);
      if (u === "Array" || u === "Option")
        return p.typeArgs?.length === 1 && o(p.typeArgs[0]);
      let d =
        t.genericDataSchemas.get(u) ??
        t.options.importedGenericDataSchemas?.get(u);
      return d !== void 0
        ? p.typeArgs?.length === d && p.typeArgs.every(o)
        : !p.typeArgs?.length &&
            ((t.runtimeSchemaNames.has(u) && !t.genericDataSchemas.has(u)) ||
              t.options.importedDataSchemas?.has(u) === !0);
    },
    a = (p) => {
      if (p.kind === "ParenthesizedTypeNode") return a(p.typeNode);
      if (p.kind === "LiteralTypeNode") return !0;
      if (p.kind === "ArrayTypeNode") return a(p.elementType);
      if (p.kind === "UnionTypeNode") return p.types.every(a);
      if (p.kind === "RecordTypeNode")
        return p.fields.every(
          (l) => l.name.name !== "__proto__" && a(l.typeAnnotation),
        );
      if (p.kind !== "TypeReferenceNode") return !1;
      let u = p.name.name;
      if (r.has(u)) return !p.typeArgs?.length;
      if (["String", "Number", "Boolean"].includes(u))
        return !p.typeArgs?.length && !t.declaredTypeNames.has(u);
      if (u === "Array" || u === "Option" || u === "JSNullish")
        return p.typeArgs?.length === 1 && a(p.typeArgs[0]);
      let d =
        t.genericDataSchemas.get(u) ??
        t.options.importedGenericDataSchemas?.get(u);
      return d !== void 0
        ? p.typeArgs?.length === d && p.typeArgs.every(o)
        : !p.typeArgs?.length &&
            ((t.runtimeSchemaNames.has(u) && !t.genericDataSchemas.has(u)) ||
              t.options.importedDataSchemas?.has(u) === !0);
    };
  if (e.body.kind === "RecordSchema") {
    for (let p of e.body.fields)
      if (p.name.name === "__proto__" || !a(p.typeAnnotation))
        throw new N(
          `Generic data schema '${e.id.name}' currently supports required, optional, or defaulted fields with primitive, local data-schema, type-parameter, array, union, verified generic application, or nested record types. Field '${p.name.name}' needs an explicit non-generic schema or contract.`,
          p.span,
        );
  } else
    for (let p of e.body.members)
      if (!a(p))
        throw new N(
          `Generic data schema '${e.id.name}' currently supports primitive, local data-schema, type-parameter, array, union, verified generic application, or nested required-record types in union members. Member '${t.emitTypeNode(p)}' needs an explicit non-generic schema or contract.`,
          p.span,
        );
  (t.addEffectImport("Schema"),
    t.addEffectImport("SchemaAST as $funkscriptSchemaAST"));
  let c = e.body;
  return t.withSchemaParameters(r, () => {
    let { typeParams: p, values: u, checks: d } = Sn(e.id.name, i);
    if (c.kind === "RecordSchema") {
      let l = c.fields.map((f) => {
          let h = f.defaultValue ? void 0 : he(f.typeAnnotation);
          if (h) {
            let E = D(t, h);
            return `  ${U(f.name.name)}: Schema.OptionFromOptionalNullOr(${E}, { onNoneEncoding: "omit" })`;
          }
          let g = yt(t, f);
          return f.defaultValue
            ? (t.addEffectImport("Effect"),
              `  ${U(f.name.name)}: ${g}.pipe(Schema.withDecodingDefaultType(Effect.sync(() => ${t.emitExpression(f.defaultValue)})))`)
            : `  ${U(f.name.name)}: ${g}`;
        }).join(`,
`),
        m = `{ ${c.fields
          .map((f) => {
            let h = t.emitTypeNode(f.typeAnnotation);
            return `readonly ${U(f.name.name)}: ${h}`;
          })
          .join("; ")} }`;
      return `${n}const ${e.id.name} = ${p}(${u}) => {
${d}
  return Schema.Struct({
${l}
  });
};
${n}type ${e.id.name}<${i.join(", ")}> = ${m};`;
    } else {
      let l = c.members.map((f) => D(t, f)).join(", "),
        m = c.members.map((f) => t.emitTypeNode(f)).join(" | ");
      return `${n}const ${e.id.name} = ${p}(${u}) => {
${d}
  return Schema.Union([${l}]);
};
${n}type ${e.id.name}<${i.join(", ")}> = ${m};`;
    }
  });
}
function Zi(t, e, n) {
  let i = e.id.name,
    r = n ? "export " : "";
  if (
    e.typeParams?.length &&
    e.body.kind !== "TypeSignatureSchema" &&
    e.body.kind !== "TaggedUnionSchema" &&
    e.body.kind !== "RecordSchema" &&
    e.body.kind !== "StructuralUnionSchema"
  )
    throw new N(
      "Generic runtime schemas are not supported yet; use a TypeScript type alias",
      e.span,
    );
  switch (e.body.kind) {
    case "RecordSchema": {
      if (t.recordContracts.has(i)) {
        let o = `${wi}$${i}`,
          a = t.emitTypeParameters(e.typeParams);
        return (
          `declare const ${o}: unique symbol;
${r}type ${i}${a} = ${t.emitTypeNode(at(e.body))} & { readonly [${o}]?: never };` +
          Yi(t, e, r)
        );
      }
      if (e.typeParams?.length) return bn(t, e, r);
      t.addEffectImport("Schema");
      let s = e.body.fields.map((o) => {
        let a = U(o.name.name),
          c = o.defaultValue ? void 0 : he(o.typeAnnotation);
        if (c) {
          let u = D(t, c);
          return `  ${a}: Schema.OptionFromOptionalNullOr(${u}, { onNoneEncoding: "omit" })`;
        }
        let p = yt(t, o);
        return o.defaultValue
          ? (t.addEffectImport("Effect"),
            `  ${a}: ${p}.pipe(Schema.withDecodingDefaultType(Effect.sync(() => ${t.emitExpression(o.defaultValue)})))`)
          : `  ${a}: ${p}`;
      }).join(`,
`);
      return `${r}const ${i} = Schema.Struct({
${s}
});
${r}type ${i} = typeof ${i}.Type;
${r}const ${i}FromUnknown = (input: unknown): ${i} => Schema.decodeUnknownSync(${i})(input);`;
    }
    case "TaggedUnionSchema": {
      t.addEffectImport("Data");
      let s = t.emitTypeParameters(e.typeParams),
        o = !!(e.typeParams && e.typeParams.length > 0),
        a = o ? `<${e.typeParams.map(() => "any").join(", ")}>` : "",
        c = o ? `<${e.typeParams.map(() => "never").join(", ")}>` : "",
        p = o ? `<${e.typeParams.map((f) => f.name.name).join(", ")}>` : "",
        u = (f) => {
          let h = new Set(),
            g = (E) => {
              E &&
                (E.kind === "TypeReferenceNode"
                  ? (h.add(E.name.name), E.typeArgs && E.typeArgs.forEach(g))
                  : E.kind === "FunctionTypeNode"
                    ? (E.params.forEach((k) => g(k.typeAnnotation)),
                      g(E.returnType))
                    : E.kind === "EffectTypeNode"
                      ? (g(E.success), g(E.error), g(E.requirements))
                      : E.kind === "RecordTypeNode"
                        ? E.fields.forEach((k) => g(k.typeAnnotation))
                        : E.kind === "IntersectionTypeNode" &&
                          E.types.forEach(g));
            };
          return (g(f), h);
        },
        d = e.body.variants.map((f) => {
          if (f.fields.length === 0) return `  ${f.name.name}: {}`;
          let h = f.fields
            .map(
              (g) =>
                `readonly ${g.name.name}: ${t.emitTypeNode(g.typeAnnotation)}`,
            )
            .join("; ");
          return `  ${f.name.name}: { ${h} }`;
        }).join(`;
`),
        l = e.body.variants.map((f) => {
          if (f.fields.length === 0) {
            let y = `${o ? `${i}${c}` : i} & { readonly _tag: ${JSON.stringify(f.name.name)} }`;
            return `${r}const ${f.name.name}: ${y} = $${i}.${f.name.name}();`;
          }
          let h = new Set();
          for (let T of f.fields) for (let y of u(T.typeAnnotation)) h.add(y);
          let g = "";
          if (o) {
            let T = e.typeParams.filter((B) => h.has(B.name.name)),
              y = e.typeParams.filter((B) => !h.has(B.name.name)),
              w = (B, x) => {
                let A = B.constraint
                  ? `${B.name.name} extends ${t.emitTypeNode(B.constraint)}`
                  : B.name.name;
                return x ? `${A} = never` : A;
              },
              F = [...T.map((B) => w(B, !1)), ...y.map((B) => w(B, !0))];
            g = `<${F.join(", ")}${F.length === 1 ? "," : ""}>`;
          }
          let E = f.fields
              .map((T) => `${T.name.name}: ${t.emitTypeNode(T.typeAnnotation)}`)
              .join(", "),
            k = f.fields.map((T) => T.name.name).join(", "),
            $ = `${o ? `${i}${p}` : i} & { readonly _tag: ${JSON.stringify(f.name.name)} }`;
          return `${r}const ${f.name.name} = ${g}(${E}): ${$} => $${i}.${f.name.name}({ ${k} });`;
        }).join(`
`),
        m = "";
      if (!o && !t.recursiveTaggedUnions.has(i)) {
        t.addEffectImport("Schema");
        let f = $n(t, e.body.variants, "  ");
        m = `
${r}const ${i} = Schema.TaggedUnion({
${f}
});
${r}const ${i}FromUnknown = (input: unknown): ${i} => Schema.decodeUnknownSync(${i})(input);`;
      } else if (o && t.genericDataSchemas.has(i)) {
        (t.addEffectImport("Schema"),
          t.addEffectImport("SchemaAST as $funkscriptSchemaAST"));
        let f = e.typeParams.map((T) => T.name.name),
          h = new Set(f),
          { typeParams: g, values: E, checks: k } = Sn(i, f),
          S = e.body.variants,
          $ = t.withSchemaParameters(h, () => $n(t, S, "    "));
        m = `

${r}const ${i} = ${g}(${E}) => {
${k}
  return Schema.TaggedUnion({
${$}
  });
};`;
      }
      return `${r}type ${i}${s} = Data.TaggedEnum<{
${d}
}>;
const $${i} = Data.taggedEnum<${i}${a}>();
${l}${m}`;
    }
    case "StructuralUnionSchema": {
      if (e.typeParams?.length) return bn(t, e, r);
      t.addEffectImport("Schema");
      let s = e.body.members.map((o) => D(t, o)).join(", ");
      return `${r}const ${i} = Schema.Union([${s}]);
${r}type ${i} = typeof ${i}.Type;
${r}const ${i}FromUnknown = (input: unknown): ${i} => Schema.decodeUnknownSync(${i})(input);`;
    }
    case "RefinementSchema": {
      let s = me(e.body.refinement),
        o = qi(s);
      if (o.length > 0) {
        (t.addEffectImport("Schema"), t.addEffectImport("Brand"));
        let p = D(t, e.body.baseType),
          u = s.map((f) => we(t, f)),
          d =
            e.body.baseType.kind === "TypeReferenceNode" &&
            e.body.baseType.name.name === "Int"
              ? "number"
              : t.emitTypeNode(e.body.baseType),
          l = o.map((f) => `Brand.Brand<${JSON.stringify(f)}>`).join(" & "),
          m = `${d} & ${l}`;
        return `${r}const ${i} = ${p}.pipe(${u.join(", ")});
${r}type ${i} = ${m};
${r}const ${i}FromUnknown = (input: unknown): ${i} => Schema.decodeUnknownSync(${i})(input);`;
      }
      t.addEffectImport("Schema");
      let a = D(t, e.body.baseType),
        c = me(e.body.refinement).map((p) => we(t, p));
      return `${r}const ${i} = ${a}.pipe(${c.join(", ")});
${r}type ${i} = typeof ${i}.Type;
${r}const ${i}FromUnknown = (input: unknown): ${i} => Schema.decodeUnknownSync(${i})(input);`;
    }
    case "TypeSignatureSchema":
      return `${r}type ${i}${t.emitTypeParameters(e.typeParams)} = ${t.emitTypeNode(e.body.signature)};`;
    case "TsDerivedSchema": {
      t.addEffectImport("Schema");
      let s,
        o = e.body.targetType;
      return (
        o.kind === "TypeReferenceNode" &&
        t.options.importedSchemas?.has(e.id.name)
          ? (s = t.options.importedSchemas.get(e.id.name))
          : o.kind === "TypeReferenceNode" && t.recordContracts.has(o.name.name)
            ? (s = D(t, o))
            : o.kind === "TypeReferenceNode" &&
                !Ce[o.name.name] &&
                o.name.name !== "Duration" &&
                o.name.name !== "UUID" &&
                !t.declaredTypeNames.has(o.name.name) &&
                o.name.name !== "Option" &&
                o.name.name !== "Array" &&
                o.name.name !== "Record"
              ? (s = t.options.importedSchemas?.get(e.id.name) ?? Xe(t, o))
              : (s = t.options.importedSchemas?.get(e.id.name) ?? D(t, o)),
        `${r}const ${i} = ${s};
${r}type ${i} = typeof ${i}.Type;
${r}const ${i}FromUnknown = (input: unknown): ${i} => Schema.decodeUnknownSync(${i})(input);`
      );
    }
    case "ImportedTsSchema": {
      t.addEffectImport("Schema");
      let s =
        t.options.importedSchemas?.get(e.id.name) ?? Xe(t, e.body.typeNode);
      return `${r}const ${i} = ${s};
${r}type ${i} = typeof ${i}.Type;
${r}const ${i}FromUnknown = (input: unknown): ${i} => Schema.decodeUnknownSync(${i})(input);`;
    }
  }
}
function er(t) {
  let e = new Set(),
    n = new Map();
  for (let o of t) {
    let a = o.kind === "ExportDeclaration" ? o.declaration : o;
    if (a.kind !== "SchemaDeclaration" || a.body.kind !== "TaggedUnionSchema")
      continue;
    let c = new Set();
    for (let p of a.body.variants)
      for (let u of p.fields) Y(u.typeAnnotation, c);
    n.set(a.id.name, c);
  }
  let i = new Map(),
    r = [],
    s = (o) => {
      let a = i.get(o);
      if (a !== "done") {
        if (a === "visiting") {
          let c = r.indexOf(o);
          if (c !== -1) for (let p of r.slice(c)) e.add(p);
          return;
        }
        (i.set(o, "visiting"), r.push(o));
        for (let c of n.get(o) ?? []) n.has(c) && s(c);
        (r.pop(), i.set(o, "done"));
      }
    };
  for (let o of n.keys()) s(o);
  return e;
}
function Y(t, e) {
  if (t)
    switch (t.kind) {
      case "TypeReferenceNode":
        e.add(t.name.name);
        for (let n of t.typeArgs ?? []) Y(n, e);
        break;
      case "ArrayTypeNode":
        Y(t.elementType, e);
        break;
      case "UnionTypeNode":
      case "IntersectionTypeNode":
        for (let n of t.types) Y(n, e);
        break;
      case "RecordTypeNode":
        for (let n of t.fields) Y(n.typeAnnotation, e);
        break;
      case "ParenthesizedTypeNode":
        Y(t.typeNode, e);
        break;
      case "FunctionTypeNode":
        for (let n of t.params) Y(n.typeAnnotation, e);
        Y(t.returnType, e);
        break;
      case "EffectTypeNode":
        (Y(t.success, e), Y(t.error, e), Y(t.requirements, e));
        break;
    }
}
function tr(t, e) {
  let n = t.emitExpression(e);
  return e.kind === "RecordExpression" ? `(${n})` : n;
}
function Tt(t, e) {
  return `${t.emitExpression(e.object)}[${t.emitExpression(e.index)}]`;
}
function Nn(t, e) {
  if (e.kind === "BindingDeclaration") return t.emitBindingDeclaration(e);
  if (e.kind === "AssignmentStatement")
    return `${e.target.kind === "Identifier" ? e.target.name : e.target.kind === "IndexExpression" ? Tt(t, e.target) : e.target.path.map((i) => i.name).join(".")} = ${t.emitExpression(e.value)};`;
  if (e.kind === "ReturnStatement") {
    if (
      (e.argument.kind === "Identifier" ||
        e.argument.kind === "UpperIdentifier") &&
      e.argument.name === "Void"
    )
      return "return;";
    let n = t.emitExpression(e.argument);
    return n.startsWith("(") && n.endsWith(")")
      ? `return ${n};`
      : `return (${n});`;
  }
  return e.kind === "WhenStatement"
    ? St(t, e)
    : `${t.emitExpression(e.expression)};`;
}
function St(t, e, n = !1) {
  let i = t.emitExpression(e.condition);
  if (e.isEarlyReturn) {
    let c = e.consequent;
    return n &&
      c.kind === "CallExpression" &&
      c.callee.kind === "MemberExpression" &&
      c.callee.object.kind === "UpperIdentifier" &&
      c.callee.object.name === "Effect" &&
      c.callee.property.name === "fail"
      ? `if (${i}) return yield* ${Se(t, c)};`
      : `if (${i}) return ${t.emitExpression(c)};`;
  }
  let r = e.consequent,
    s = r.statements.map((c) => "  " + Nn(t, c)).join(`
`),
    o =
      r.finalExpression &&
      (r.finalExpression.kind !== "Identifier" ||
        r.finalExpression.name !== "_error")
        ? `  ${t.emitExpression(r.finalExpression)};`
        : "",
    a = [s, o].filter(Boolean).join(`
`);
  return `if (${i}) {
${a}
}`;
}
function Se(t, e) {
  if (e.kind === "JsExpression") return t.emitJsExpression(e);
  if (e.kind === "ParBlockExpression") return Pn(t, e);
  if (e.kind === "EffectBlockExpression") return Rn(t, e);
  if (e.kind === "CallExpression" && e.callee.kind === "MemberExpression") {
    let n = e.callee.object;
    if (n.kind === "UpperIdentifier")
      return Te.has(n.name) ||
        t.effectModuleBindings.has(n.name) ||
        t.isImportedNamespace(n.name) ||
        n.name === "Promise"
        ? (Te.has(n.name) &&
            !t.isUserBinding(n.name) &&
            t.addEffectImport(n.name),
          `${n.name}.${t.emitMemberProperty(e.callee)}(${e.args.map((i) => t.emitExpression(i)).join(", ")})`)
        : `(yield* ${n.name}).${e.callee.property.name}(${e.args.map((i) => t.emitExpression(i)).join(", ")})`;
  }
  return t.emitExpression(e);
}
function Rn(t, e) {
  t.addEffectImport("Effect");
  let n = e.body.map((o) =>
      o.kind === "EffectBindStatement"
        ? `    const ${t.emitBindingTarget(o.id)} = yield* ${Se(t, o.effect)};`
        : o.kind === "EffectDiscardStatement"
          ? `    yield* ${Se(t, o.effect)};`
          : o.kind === "BindingDeclaration"
            ? `    ${t.emitBindingDeclaration(o)}`
            : o.kind === "AssignmentStatement"
              ? `    ${o.target.kind === "Identifier" ? o.target.name : o.target.kind === "IndexExpression" ? Tt(t, o.target) : o.target.path.map((c) => c.name).join(".")} = ${t.emitExpression(o.value)};`
              : o.kind === "WhenStatement"
                ? `    ${St(t, o, !0)}`
                : "",
    ).join(`
`),
    r =
      (e.finalExpression.kind === "Identifier" ||
        e.finalExpression.kind === "UpperIdentifier") &&
      e.finalExpression.name === "Void"
        ? "    return;"
        : `    return ${t.emitExpression(e.finalExpression)};`,
    s = `Effect.gen(function* () {
${n}
${r}
  })`;
  return e.unscoped ? s : `Effect.scoped(${s})`;
}
function Pn(t, e) {
  t.addEffectImport("Effect");
  let n = [],
    i = [],
    r = [],
    s = e.body.flatMap((f) =>
      f.kind === "EffectBindStatement" ? t.collectBindingNames(f.id) : [],
    ),
    o = 0,
    a = !1;
  for (let f of e.body)
    if (f.kind === "EffectBindStatement") {
      let h = f.id.kind === "Identifier";
      a ||= !h;
      let g = h ? f.id.name : `__funkscriptPar${o++}`;
      for (; !h && s.includes(g);) g = `__funkscriptPar${o++}`;
      let E = Se(t, f.effect);
      (n.push(`      ${h ? g : JSON.stringify(g)}: ${E}`),
        r.push({ resultKey: g, target: f.id }),
        h && i.push(g));
    } else if (f.kind === "EffectDiscardStatement") {
      let h = Se(t, f.effect);
      n.push(`      _: ${h}`);
    }
  let c = e.concurrency ? t.emitExpression(e.concurrency) : '"inherit"',
    u = `Effect.all(${`{
${n.join(`,
`)}
    }`}, { concurrency: ${c} })`;
  if (
    !a &&
    (!e.hasExplicitReturn ||
      (e.finalExpression.kind === "RecordExpression" &&
        e.finalExpression.entries.length === i.length &&
        e.finalExpression.entries.every((f, h) =>
          f.kind === "ShorthandEntry"
            ? f.key.name === i[h]
            : f.kind === "FieldEntry"
              ? f.key.name === i[h] &&
                f.value.kind === "Identifier" &&
                f.value.name === i[h]
              : !1,
        )))
  )
    return u;
  let l = t.emitExpression(e.finalExpression),
    m = e.finalExpression.kind === "RecordExpression" ? `(${l})` : l;
  if (a) {
    let f = "__funkscriptParResult";
    for (; s.includes(f);) f += "_";
    let h = r.map(
      ({ resultKey: g, target: E }) =>
        `  const ${t.emitBindingTarget(E)} = ${f}[${JSON.stringify(g)}];`,
    ).join(`
`);
    return `Effect.map(${u}, (${f}) => {
${h}
  return ${m};
})`;
  }
  return `Effect.map(${u}, ({ ${i.join(", ")} }) => ${m})`;
}
function nr(t, e) {
  t.activeDraftParams.add(e.draftParam.name);
  try {
    let n =
      e.body.kind === "BlockStatement" &&
      e.body.finalExpression?.kind === "Identifier" &&
      e.body.finalExpression.name === e.draftParam.name
        ? t.emitFunctionBody({ ...e.body, finalExpression: void 0 })
        : t.emitFunctionBody(e.body);
    return `(${e.draftParam.name}) => {
${n}
}`;
  } finally {
    t.activeDraftParams.delete(e.draftParam.name);
  }
}
function An(t) {
  return t.kind === "Identifier" || t.kind === "UpperIdentifier"
    ? t.name
    : t.kind === "MemberExpression"
      ? An(t.object)
      : t.kind === "CallExpression"
        ? An(t.callee)
        : null;
}
function ir(t) {
  return ht.has(t);
}
var $t = {
    decodeJson: "Schema.decodeUnknownEffect",
    decodeJsonSync: "Schema.decodeUnknownSync",
    encodeJson: "Schema.encodeEffect",
    encodeJsonSync: "Schema.encodeSync",
  },
  bt = class {
    constructor(e, n, i = {}) {
      this.program = e;
      this.options = i;
      ((this.modularEffectImports = i.modularEffectImports ?? !1),
        (this.preserveFunImports = i.preserveFunImports ?? !1));
      for (let [u, d] of i.importedRecordContracts ?? [])
        this.recordContracts.set(u, d);
      for (let [u, d] of i.importedNullishSchemas ?? [])
        this.nullishSchemaFields.set(u, new Map(d));
      for (let [u, d] of i.importedTaggedUnionVariants ?? []) {
        "recursiveSchema" in d &&
          d.recursiveSchema &&
          this.recursiveTaggedUnions.add(u);
        let l = d.returnedVariant;
        if (l) {
          this.importedTaggedFactories.set(u, l);
          continue;
        }
        (this.taggedUnionVariants.set(u, new Set(d)),
          this.importedTaggedUnionNames.add(u));
        let m = d.typeParameters;
        m && this.taggedUnionParameters.set(u, m);
      }
      let r = !1,
        s = (n ?? e)?.body ?? [];
      for (let u of s) {
        let d = u.kind === "ExportDeclaration" ? u.declaration : u;
        if (u.kind === "ImportDeclaration") {
          for (let l of u.specifiers)
            l.local.name === "Schema" &&
              (u.isTypeOnly ||
                l.isTypeOnly ||
                u.source.raw !== '"effect"' ||
                l.imported.name !== "Schema") &&
              (r = !0);
          if (
            (u.namespaceBinding?.name === "Schema" &&
              (u.isTypeOnly || u.source.raw !== '"effect/Schema"') &&
              (r = !0),
            !u.isTypeOnly)
          ) {
            for (let l of u.specifiers)
              l.isTypeOnly || this.userImportBindings.add(l.local.name);
            u.namespaceBinding &&
              (this.userImportBindings.add(u.namespaceBinding.name),
              this.moduleNamespaceBindings.add(u.namespaceBinding.name));
          }
        }
        if (u.kind === "ImportDeclaration" && u.source.raw === '"effect"')
          for (let l of u.specifiers) this.userEffectBindings.add(l.local.name);
        if (u.kind === "ImportDeclaration" && u.source.raw === '"es-toolkit"')
          for (let l of u.specifiers)
            this.userEsToolkitBindings.add(l.local.name);
        if (
          u.kind === "ImportDeclaration" &&
          /^"effect(?:\/|")/.test(u.source.raw)
        ) {
          for (let l of u.specifiers)
            this.effectModuleBindings.add(l.local.name);
          u.namespaceBinding &&
            (this.effectModuleBindings.add(u.namespaceBinding.name),
            u.source.raw === `"effect/${u.namespaceBinding.name}"` &&
              this.userEffectBindings.add(u.namespaceBinding.name));
        }
        ((d.kind === "SchemaDeclaration" ||
          d.kind === "ErrorDeclaration" ||
          d.kind === "ServiceDeclaration") &&
          this.declaredTypeNames.add(d.id.name),
          d.kind === "BindingDeclaration" &&
            "name" in d.id &&
            this.bindings.set(d.id.name, d));
      }
      this.unsafeSchemaBinding = r;
      let o = new Set();
      for (let [u] of this.recordContracts) o.add(u);
      for (let u of s) {
        let d = u.kind === "ExportDeclaration" ? u.declaration : u;
        d.kind === "SchemaDeclaration" &&
          d.body.kind === "TypeSignatureSchema" &&
          (o.add(d.id.name),
          d.typeParams?.length ||
            this.typeSignatureSchemas.set(d.id.name, d.body.signature));
      }
      for (let u of s) {
        let d = u.kind === "ExportDeclaration" ? u.declaration : u;
        if (d.kind === "SchemaDeclaration" && d.body.kind === "RecordSchema") {
          let l = new Map();
          for (let m of d.body.fields) {
            let f = this.unwrapTypeAlias(m.typeAnnotation);
            f?.kind === "TypeReferenceNode" &&
              f.name.name === "JSNullish" &&
              l.set(m.name.name, f);
          }
          l.size && this.nullishSchemaFields.set(d.id.name, l);
        }
      }
      let a = (u) =>
          u.kind === "LiteralTypeNode"
            ? !0
            : u.kind === "UnionTypeNode"
              ? u.types.every(a)
              : u.kind === "ParenthesizedTypeNode"
                ? a(u.typeNode)
                : u.kind === "TypeReferenceNode" &&
                  !u.typeArgs?.length &&
                  ((["String", "Number", "Boolean"].includes(u.name.name) &&
                    !this.declaredTypeNames.has(u.name.name)) ||
                    this.identityRecordSchemas.has(u.name.name)),
        c = !0;
      for (; c;) {
        c = !1;
        for (let u of s) {
          let d = u.kind === "ExportDeclaration" ? u.declaration : u;
          d.kind !== "SchemaDeclaration" ||
            d.body.kind !== "RecordSchema" ||
            d.typeParams?.length ||
            this.identityRecordSchemas.has(d.id.name) ||
            (d.body.fields.every(
              (l) => !l.defaultValue && a(l.typeAnnotation),
            ) &&
              (this.identityRecordSchemas.add(d.id.name), (c = !0)));
        }
      }
      for (let u of s) {
        let d = u.kind === "ExportDeclaration" ? u.declaration : u;
        if (
          d.kind === "SchemaDeclaration" &&
          d.body.kind === "TaggedUnionSchema"
        ) {
          (this.taggedUnionParameters.set(d.id.name, d.typeParams ?? []),
            this.importedTaggedUnionNames.delete(d.id.name),
            this.taggedUnionVariants.set(
              d.id.name,
              new Set(d.body.variants.map((l) => l.name.name)),
            ));
          for (let l of d.body.variants)
            this.variantFields.set(
              l.name.name,
              l.fields.map((m) => m.name.name),
            );
        }
      }
      for (let u of s) {
        let d = u.kind === "ExportDeclaration" ? u.declaration : u;
        d.kind === "SchemaDeclaration" &&
          d.body.kind === "TaggedUnionSchema" &&
          !d.typeParams?.length &&
          d.body.variants.length > 0 &&
          d.body.variants.every((l) =>
            l.fields.every(
              (m) =>
                m.name.name !== "_tag" &&
                m.typeAnnotation.kind === "TypeReferenceNode" &&
                !m.typeAnnotation.typeArgs?.length &&
                ((["String", "Number", "Boolean"].includes(
                  m.typeAnnotation.name.name,
                ) &&
                  !this.declaredTypeNames.has(m.typeAnnotation.name.name)) ||
                  this.identityRecordSchemas.has(m.typeAnnotation.name.name) ||
                  this.options.importedIdentitySchemas?.has(
                    m.typeAnnotation.name.name,
                  ) === !0),
            ),
          ) &&
          this.checkedTaggedSchemas.set(d.id.name, d.body);
      }
      let p = !0;
      for (; p;) {
        p = !1;
        for (let u of s) {
          let d = u.kind === "ExportDeclaration" ? u.declaration : u;
          if (
            d.kind === "SchemaDeclaration" &&
            d.body.kind === "RecordSchema" &&
            !o.has(d.id.name)
          ) {
            let l = new Set(o);
            for (let m of d.typeParams ?? []) l.delete(m.name.name);
            Di(d.body, l) && (o.add(d.id.name), (p = !0));
          }
        }
      }
      for (let u of er(s)) this.recursiveTaggedUnions.add(u);
      for (let u of s) {
        let d = u.kind === "ExportDeclaration" ? u.declaration : u;
        d.kind === "SchemaDeclaration" &&
          (d.body.kind === "RecordSchema" && o.has(d.id.name)
            ? this.recordContracts.set(d.id.name, at(d.body))
            : ((d.body.kind === "RecordSchema" && !o.has(d.id.name)) ||
                d.body.kind === "StructuralUnionSchema" ||
                (d.body.kind === "TaggedUnionSchema" &&
                  !d.typeParams?.length &&
                  !this.recursiveTaggedUnions.has(d.id.name)) ||
                d.body.kind === "RefinementSchema" ||
                d.body.kind === "TsDerivedSchema" ||
                d.body.kind === "ImportedTsSchema") &&
              this.runtimeSchemaNames.add(d.id.name));
      }
      for (let u of s) {
        let d = u.kind === "ExportDeclaration" ? u.declaration : u;
        d.kind !== "SchemaDeclaration" ||
          !d.typeParams?.length ||
          this.recordContracts.has(d.id.name) ||
          (d.body.kind === "RecordSchema" ||
          d.body.kind === "StructuralUnionSchema"
            ? (this.genericDataSchemas.set(d.id.name, d.typeParams.length),
              this.genericSchemaDeclarations.set(d.id.name, d))
            : d.body.kind === "TaggedUnionSchema" &&
              this.canEmitGenericTaggedUnion(d) &&
              (this.genericDataSchemas.set(d.id.name, d.typeParams.length),
              this.genericSchemaDeclarations.set(d.id.name, d)));
      }
    }
    program;
    options;
    nativeCategories = new Map();
    effectImports = new Set();
    parameterScopes = [];
    variableTypeScopes = [];
    localBindingScopes = [];
    recordScopes = [];
    userEffectBindings = new Set();
    effectModuleBindings = new Set();
    moduleNamespaceBindings = new Set();
    userEsToolkitBindings = new Set();
    userImportBindings = new Set();
    esToolkitImports = new Set();
    needsTsPattern = !1;
    needsMutative = !1;
    needsReferenceEquality = !1;
    needsJsInterop = !1;
    needsDecodeUnknown = !1;
    needsFromNullishOrElse = !1;
    needsFromNullishOr = !1;
    needsOptionTry = !1;
    primitiveIdentifiers = new Set();
    placeholderCounter = 0;
    bindings = new Map();
    emitCtx = {
      inPipelineStage: !1,
      currentPlaceholderParam: null,
      inTryContext: !1,
      pendingTryThunk: !1,
      pendingTryRecord: !1,
    };
    withEmitContext(e, n) {
      let i = this.emitCtx;
      this.emitCtx = { ...i, ...e };
      try {
        return n();
      } finally {
        this.emitCtx = i;
      }
    }
    activeDraftParams = new Set();
    declaredTypeNames = new Set();
    runtimeSchemaNames = new Set();
    genericDataSchemas = new Map();
    genericSchemaDeclarations = new Map();
    get activeSchemaParameters() {
      return this.emitCtx.activeSchemaParameters;
    }
    withSchemaParameters(e, n) {
      return this.withEmitContext({ activeSchemaParameters: e }, n);
    }
    unsafeSchemaBinding;
    recordContracts = new Map();
    nullishSchemaFields = new Map();
    typeSignatureSchemas = new Map();
    needsCheckedRecordDecoder = !1;
    checkedCallbackKinds = new Set();
    identityRecordSchemas = new Set();
    checkedTaggedSchemas = new Map();
    recursiveTaggedUnions = new Set();
    variantFields = new Map();
    taggedUnionVariants = new Map();
    taggedUnionParameters = new Map();
    importedTaggedUnionNames = new Set();
    importedTaggedFactories = new Map();
    modularEffectImports;
    preserveFunImports;
    getRecordTypeNode(e) {
      return this.recordContracts.get(e);
    }
    addEffectImport(e) {
      this.effectImports.add(e);
    }
    emit() {
      let e =
          this.program?.body.map((a) => this.emitTopLevelDeclaration(a)) ?? [],
        n = "",
        i = Array.from(this.effectImports).filter((a) => {
          let c = /^(.+?)\s+as\s+(.+)$/.exec(a),
            p = c ? c[2] : a;
          return mt[c ? c[1] : a]
            ? !this.userImportBindings.has(p)
            : !this.userEffectBindings.has(p);
        }),
        r = (a, c) => {
          if (this.modularEffectImports) return c;
          let p = this.program?.body.find(
            (l) =>
              l.kind === "ImportDeclaration" &&
              (l.source.raw === JSON.stringify(a) ||
                l.source.raw === `'${a}'`) &&
              !l.isSideEffect &&
              !l.isTypeOnly &&
              !l.defaultBinding &&
              !l.namespaceBinding &&
              l.specifiers.length > 0,
          );
          if (!p || p.kind !== "ImportDeclaration") return c;
          let u = this.program.body.indexOf(p);
          return (
            (e[u] = ""),
            [
              ...p.specifiers.map(
                (l) =>
                  `${l.isTypeOnly ? "type " : ""}${l.imported.name}${l.imported.name === l.local.name ? "" : ` as ${l.local.name}`}`,
              ),
              ...c,
            ]
          );
        };
      if (i.length > 0)
        if (this.modularEffectImports)
          for (let a of i.sort()) {
            let c = /^(.+?)\s+as\s+(.+)$/.exec(a),
              p = c ? c[1] : a,
              u = c ? c[2] : a,
              d = mt[p];
            if (p === "pipe") {
              let l = u === p ? "pipe" : `pipe as ${u}`;
              n += `import { ${l} } from "effect/Function";
`;
            } else if (d) {
              let l = u === p ? p : `${p} as ${u}`;
              n += `import { ${l} } from ${JSON.stringify(d)};
`;
            } else
              n += `import * as ${u} from "effect/${p}";
`;
          }
        else {
          let a = new Map();
          for (let c of i.sort()) {
            let p = /^(.+?)\s+as\s+(.+)$/.exec(c),
              u = p ? p[1] : c,
              d = mt[u] ?? "effect",
              l = a.get(d) ?? [];
            (l.push(c), a.set(d, l));
          }
          for (let c of [...a.keys()].sort()) {
            let p = a.get(c),
              u = r(c, p);
            n += `import { ${u.join(", ")} } from ${JSON.stringify(c)};
`;
          }
        }
      let s = Array.from(this.esToolkitImports)
        .filter((a) => !this.userEsToolkitBindings.has(a))
        .map((a) => (a === "slug" ? "kebabCase as slug" : a))
        .sort((a, c) => a.localeCompare(c));
      if (s.length > 0) {
        let a = r("es-toolkit", s);
        n += `import { ${a.join(", ")} } from "es-toolkit";
`;
      }
      if (this.needsCheckedRecordDecoder) {
        let a = ["decodeCheckedRecord as $funkscriptDecodeCheckedRecord"];
        (this.checkedCallbackKinds.has("sync") &&
          a.push("checkedSync as $funkscriptCheckedSync"),
          this.checkedCallbackKinds.has("void") &&
            a.push("checkedSyncVoid as $funkscriptCheckedSyncVoid"),
          this.checkedCallbackKinds.has("effect") &&
            a.push(
              "checkedEffect as $funkscriptCheckedEffect",
              "type CallbackBoundaryError as $funkscriptCallbackBoundaryError",
            ),
          (n += `import { ${a.join(", ")} } from "funkscript/callback";
`));
      }
      (this.needsTsPattern &&
        (n += `import { match, P } from "ts-pattern";
`),
        this.needsMutative &&
          (n += `import { create } from "mutative";
`),
        this.needsJsInterop &&
          (n += `import { jsInterop as __funkscriptJs } from "funkscript/js";
`));
      let o = Gi({
        fromNullishOrElse: this.needsFromNullishOrElse,
        fromNullishOr: this.needsFromNullishOr,
        optionTry: this.needsOptionTry,
      });
      return (
        o.length > 0 &&
          (n += `import { ${o.join(", ")} } from "funkscript/runtime";
`),
        (n += Vi({
          referenceEquality: this.needsReferenceEquality,
          decodeUnknown: this.needsDecodeUnknown,
        })),
        n.length > 0 &&
          (n += `
`),
        n +
          e
            .join(
              `

`,
            )
            .trim() +
          `
`
      );
    }
    emitTopLevelDeclaration(e, n = !1) {
      return an(this, e, n);
    }
    emitSchemaDeclaration(e, n) {
      return Zi(this, e, n);
    }
    emitSchemaTypeField(e, n) {
      return D(this, e, n);
    }
    emitErrorDeclaration(e, n) {
      return nn(this, e, n);
    }
    emitServiceDeclaration(e, n) {
      return rn(this, e, n);
    }
    isPrimitiveType(e) {
      return ct(e);
    }
    isPrimitive(e) {
      return !!(
        e.kind === "NumberLiteral" ||
        e.kind === "StringLiteral" ||
        e.kind === "BooleanLiteral" ||
        e.kind === "UnaryExpression" ||
        e.kind === "BinaryExpression" ||
        (e.kind === "Identifier" && this.primitiveIdentifiers.has(e.name))
      );
    }
    isOptionalParameter(e) {
      return (
        [...this.parameterScopes]
          .reverse()
          .find((n) => n.has(e))
          ?.get(e) ?? !1
      );
    }
    recordFields(e) {
      for (let n = this.recordScopes.length - 1; n >= 0; n--)
        if (this.recordScopes[n].has(e)) return this.recordScopes[n].get(e);
    }
    recordField(e) {
      if (e.kind === "IndexExpression" && e.index.kind === "StringLiteral") {
        let i = e.index.parts
          .map((s) => ("value" in s ? String(s.value) : ""))
          .join("");
        return (
          e.object.kind === "Identifier"
            ? this.recordFields(e.object.name)
            : this.recordField(e.object)?.fields
        )?.get(i);
      }
      return e.kind !== "MemberExpression"
        ? void 0
        : (e.object.kind === "Identifier"
            ? this.recordFields(e.object.name)
            : this.recordField(e.object)?.fields
          )?.get(e.property.name);
    }
    getTypeNodeForIdentifier(e) {
      for (let n = this.variableTypeScopes.length - 1; n >= 0; n--)
        if (this.variableTypeScopes[n].has(e))
          return this.variableTypeScopes[n].get(e);
      return this.bindings.get(e)?.typeAnnotation;
    }
    unwrapTypeAlias(e, n = new Set()) {
      let i = e;
      for (
        ;
        i?.kind === "TypeReferenceNode" &&
        !i.typeArgs?.length &&
        this.typeSignatureSchemas.has(i.name.name) &&
        !n.has(i.name.name);
      )
        (n.add(i.name.name), (i = this.typeSignatureSchemas.get(i.name.name)));
      return i;
    }
    getTypeNodeForExpression(e) {
      return this.unwrapTypeAlias(this.resolveExpressionTypeNode(e, new Set()));
    }
    resolveExpressionTypeNode(e, n) {
      if (e.kind === "Identifier") {
        for (let r = this.variableTypeScopes.length - 1; r >= 0; r--)
          if (this.variableTypeScopes[r].has(e.name))
            return this.variableTypeScopes[r].get(e.name);
        if (n.has(e.name)) return;
        let i = this.bindings.get(e.name);
        return i
          ? i.typeAnnotation
            ? i.typeAnnotation
            : (n.add(e.name), this.resolveExpressionTypeNode(i.init, n))
          : void 0;
      }
      if (e.kind === "FunctionExpression" && e.returnType)
        return {
          kind: "FunctionTypeNode",
          params: e.params,
          typeParams: e.typeParams,
          returnType: e.returnType,
          span: e.span,
        };
      if (e.kind === "CallExpression") {
        let i = this.resolveExpressionTypeNode(e.callee, n);
        if (i?.kind === "FunctionTypeNode") return i.returnType;
      }
      if (e.kind === "MemberExpression") {
        let i = this.resolveExpressionTypeNode(e.object, n);
        if (!i) return;
        let r = i;
        if (r.kind === "TypeReferenceNode") {
          let s = this.nullishSchemaFields
            .get(r.name.name)
            ?.get(e.property.name);
          if (s) return s;
          r.name.name === "Option" && r.typeArgs?.length === 1
            ? (r = r.typeArgs[0])
            : (r = this.recordContracts.get(r.name.name));
        }
        if (r?.kind === "RecordTypeNode")
          return r.fields.find((o) => o.name.name === e.property.name)
            ?.typeAnnotation;
      }
    }
    isTargetNativeCategory(e, n, i, r = new Set()) {
      if (
        (n === "array" && e.kind === "ArrayExpression") ||
        (n === "string" &&
          (e.kind === "StringLiteral" || e.kind === "TemplateLiteral"))
      )
        return !0;
      if (e.kind === "CallExpression") {
        let o = e.callee;
        if (
          (o.kind === "Identifier" || o.kind === "UpperIdentifier") &&
          ((n === "array" && o.name === "Array") ||
            (n === "collection" &&
              (o.name === "Map" ||
                o.name === "Set" ||
                o.name === "WeakMap" ||
                o.name === "WeakSet")) ||
            (n === "date" && o.name === "Date"))
        )
          return !0;
      }
      let s = this.getTypeNodeForExpression(e);
      if (s) {
        if (s.kind === "ArrayTypeNode") return n === "array";
        if (s.kind === "TypeReferenceNode") {
          let o = s.name.name;
          return o === "Array" || o === "ReadonlyArray"
            ? n === "array"
            : o === "String" || o === "string"
              ? n === "string"
              : o === "Map" || o === "Set" || o === "WeakMap" || o === "WeakSet"
                ? n === "collection"
                : o === "Date"
                  ? n === "date"
                  : !1;
        }
        if (s.kind === "RecordTypeNode" || s.kind === "FunctionTypeNode")
          return !1;
      }
      if (e.kind === "Identifier") {
        let o = e.name,
          a = this.bindings.get(o);
        if (
          a &&
          !r.has(o) &&
          (r.add(o), this.isTargetNativeCategory(a.init, n, i, r))
        )
          return !0;
      }
      if (this.options.context) {
        let o = this.options.context,
          a = o.getCurrentSource();
        if (a !== void 0 && e.kind === "Identifier") {
          if (!this.nativeCategories.has(e.name)) {
            let p = void 0;
            this.nativeCategories.set(e.name, p);
          }
          let c = this.nativeCategories.get(e.name);
          if (c) return c.has(n);
        }
      }
      return !1;
    }
    isHtmlPropsType(e) {
      return e
        ? e.kind === "TypeReferenceNode" && e.name.name === "HtmlProps"
          ? !0
          : e.kind === "IntersectionTypeNode"
            ? e.types.some((n) => this.isHtmlPropsType(n))
            : !1
        : !1;
    }
    isOptionalValue(e) {
      return e.kind === "Identifier"
        ? this.isOptionalParameter(e.name)
        : e.kind === "MemberExpression"
          ? (this.recordField(e)?.optional ?? !1)
          : e.kind === "IndexExpression";
    }
    validateRecordDefault(e, n, i) {
      let r = (s, o, a) => {
        if (!s || typeof s != "object") return;
        if (Array.isArray(s)) {
          for (let p of s) r(p, o, a);
          return;
        }
        let c = s;
        if (c.kind === "Identifier" && typeof c.name == "string") {
          if (
            (o?.kind === "MemberExpression" && a === "property") ||
            (o?.kind === "FieldEntry" && a === "key")
          )
            return;
          if (n.has(c.name))
            throw new N(
              `Defaulted record field cannot reference its own record parameter '${c.name}'`,
              c.span,
            );
          if (i.has(c.name))
            throw new N(
              `Parameter '${c.name}' cannot be referenced in a default value before its declaration`,
              c.span,
            );
        }
        for (let [p, u] of Object.entries(c))
          p !== "span" &&
            p !== "typeAnnotation" &&
            p !== "returnType" &&
            r(u, c, p);
      };
      r(e);
    }
    emitBindingDeclaration(e, n = !1) {
      return sn(this, e, n);
    }
    emitBindingTarget(e) {
      if (e.kind === "Identifier" || e.kind === "UpperIdentifier")
        return e.name;
      if (e.kind === "VariablePattern") return e.name.name;
      if (e.kind === "WildcardPattern" || e.kind === "LiteralPattern")
        return "";
      if (e.kind === "RestPattern") {
        let n = this.emitBindingTarget(e.argument);
        return n ? `...${n}` : "";
      }
      if (e.kind === "RecordPattern")
        return `{ ${e.fields.map((i) => (i.isRest ? `...${i.key.name}` : !i.pattern || (i.pattern.kind === "VariablePattern" && i.pattern.name.name === i.key.name) ? i.key.name : `${i.key.name}: ${this.emitBindingTarget(i.pattern)}`)).join(", ")} }`;
      if (e.kind === "ArrayPattern") {
        let n = e.elements.map((i) => this.emitBindingTarget(i));
        for (; n.length > 0 && n[n.length - 1] === "";) n.pop();
        return `[${n.join(", ")}]`;
      }
      return "_";
    }
    collectBindingNames(e) {
      return ee(e);
    }
    emitExpression(e) {
      switch (e.kind) {
        case "NumberLiteral":
          return e.raw;
        case "StringLiteral":
          return this.emitStringLiteral(e);
        case "TemplateLiteral":
          return this.emitTemplateLiteral(e);
        case "TaggedTemplateExpression":
          return this.emitTaggedTemplateExpression(e);
        case "BooleanLiteral":
          return e.value ? "true" : "false";
        case "Identifier":
        case "UpperIdentifier":
          if (this.recordContracts.has(e.name))
            throw new N(
              `${e.name} is a compile-time record contract, not a runtime schema. Validate data separately and use an explicit checked callback boundary for foreign functions.`,
              e.span,
            );
          if (e.name === "Void") return "undefined";
          if (e.name === "dbg" && !this.isUserBinding("dbg"))
            return "((__v: any) => { console.log(__v); return __v; })";
          Te.has(e.name) &&
            !xi.has(e.name) &&
            !this.isUserBinding(e.name) &&
            this.effectImports.add(e.name);
          let n = this.recordFields(e.name);
          if (n) {
            let i = [...n.entries()].filter(([r, s]) => s.defaultBinding);
            if (i.length > 0)
              return `({ ...${e.name}, ${i.map(([r, s]) => `${r}: ${s.defaultBinding}`).join(", ")} })`;
          }
          return e.name;
        case "Placeholder":
          return this.emitCtx.currentPlaceholderParam ?? "__placeholder";
        case "TypedHole":
          return `(() => { throw new Error("Typed hole reached: ${e.label || "???"}"); })()`;
        case "PipelineExpression":
          return this.emitPipelineExpression(e);
        case "BinaryExpression":
          return this.emitBinaryExpression(e);
        case "UnaryExpression":
          return this.emitUnaryExpression(e);
        case "CallExpression":
          return this.emitCallExpression(e);
        case "ServiceLayerExpression":
          return (
            this.addEffectImport("Layer as $funkscriptServiceLayer"),
            `$funkscriptServiceLayer.${e.implementation.kind === "RecordExpression" ? "succeed" : "effect"}(${this.emitExpression(e.service)}, ${this.emitExpression(e.implementation)})`
          );
        case "MemberExpression": {
          let i = e.property.name;
          if (
            i === "decodeJson" ||
            i === "decodeJsonSync" ||
            i === "encodeJson" ||
            i === "encodeJsonSync"
          ) {
            this.effectImports.add("Schema");
            let o = this.emitExpression(e.object),
              a = "Schema.decodeUnknownEffect";
            return (
              i === "decodeJsonSync"
                ? (a = "Schema.decodeUnknownSync")
                : i === "encodeJson"
                  ? (a = "Schema.encodeEffect")
                  : i === "encodeJsonSync" && (a = "Schema.encodeSync"),
              `${a}(Schema.fromJsonString(${o}))`
            );
          }
          let r = `${this.emitExpression(e.object)}.${this.emitMemberProperty(e)}`,
            s = this.recordField(e);
          return s?.defaultBinding
            ? s.defaultBinding
            : s?.optional
              ? (this.effectImports.add("Option"), `Option.fromNullishOr(${r})`)
              : r;
        }
        case "IndexExpression": {
          let i = `${this.emitExpression(e.object)}[${this.emitExpression(e.index)}]`,
            r = this.recordField(e);
          return r?.defaultBinding
            ? r.defaultBinding
            : r?.optional
              ? (this.effectImports.add("Option"), `Option.fromNullishOr(${i})`)
              : e.index.kind === "StringLiteral"
                ? i
                : ((this.needsFromNullishOr = !0), `fromNullishOr(${i})`);
        }
        case "RecordExpression":
          return this.emitRecordExpression(e);
        case "ArrayExpression":
          return `[${e.elements.map((i) => this.emitExpression(i)).join(", ")}]`;
        case "FunctionExpression":
          return this.emitFunctionExpression(e);
        case "MutBlockExpression":
          return (
            (this.needsMutative = !0),
            `create(${this.emitMutativeRecipe(e)})`
          );
        case "MatchExpression":
          return this.emitMatchExpression(e);
        case "EffectBlockExpression":
          return this.emitEffectBlockExpression(e);
        case "ParBlockExpression":
          return this.emitParBlockExpression(e);
        case "JSXElement":
          return this.emitJsxElement(e);
        case "JSXSelfClosingElement":
          return this.emitJsxSelfClosingElement(e);
        case "JsExpression":
          return this.emitJsExpression(e);
        case "TsEscapeExpression":
          return e.code;
        case "SpreadElement":
          return `...${this.emitExpression(e.argument)}`;
      }
    }
    emitJsExpression(e) {
      this.needsJsInterop = !0;
      let n = this.emitInTryContext(e.expression);
      return e.expression.kind === "FunctionExpression" &&
        e.expression.params.length === 0
        ? `__funkscriptJs(${n}, false)`
        : `__funkscriptJs(() => ${e.expression.kind === "RecordExpression" ? `(${n})` : n}, false)`;
    }
    emitMemberProperty(e) {
      if (e.object.kind === "UpperIdentifier" && e.object.name === "Effect") {
        let n =
          e.property.name === "catchAll"
            ? "catch"
            : e.property.name === "fork"
              ? "forkChild"
              : void 0;
        if (n)
          throw new N(
            `Effect.${e.property.name} was removed; use Effect.${n} instead.`,
            e.span,
          );
      }
      return e.property.name;
    }
    emitMutativeRecipe(e) {
      return nr(this, e);
    }
    emitStringLiteral(e) {
      return e.parts.length === 1 && e.parts[0].kind === "StringRawPart"
        ? JSON.stringify(e.parts[0].value)
        : `\`${e.parts.map((i) => (i.kind === "StringRawPart" ? i.value.replace(/`/g, "\\`").replace(/\${/g, "\\${") : `\${${this.emitExpression(i.expression)}}`)).join("")}\``;
    }
    emitTemplateLiteral(e) {
      return `\`${e.parts.map((i) => (i.kind === "StringRawPart" ? i.value.replace(/`/g, "\\`").replace(/\${/g, "\\${") : `\${${this.emitExpression(i.expression)}}`)).join("")}\``;
    }
    emitTaggedTemplateExpression(e) {
      let n = this.emitExpression(e.tag),
        i = "";
      return (
        e.typeArguments &&
          e.typeArguments.length > 0 &&
          (i =
            "<" +
            e.typeArguments.map((r) => this.emitTypeNode(r)).join(", ") +
            ">"),
        `${n}${i}${this.emitTemplateLiteral(e.template)}`
      );
    }
    emitDbg(e, n = !1) {
      if (!e || e.length === 0)
        return n
          ? "((__v) => { console.log(__v); return __v; })"
          : "((__v: any) => { console.log(__v); return __v; })";
      if (n)
        return `((__v) => { console.log(${this.emitExpression(e[0])}, __v); return __v; })`;
      if (e.length === 1)
        return `((__v) => { console.log(__v); return __v; })(${this.emitExpression(e[0])})`;
      let i = this.emitExpression(e[0]),
        r = this.emitExpression(e[1]);
      return `((__v) => { console.log(${i}, __v); return __v; })(${r})`;
    }
    emitFromNullish(e, n) {
      return (
        e === "fromNullishOrElse"
          ? (this.needsFromNullishOrElse = !0)
          : (this.needsFromNullishOr = !0),
        n ? `${e}(${n.map((i) => this.emitExpression(i)).join(", ")})` : e
      );
    }
    withPlaceholderParam(e) {
      let n = this.emitCtx.currentPlaceholderParam
        ? `__p${++this.placeholderCounter}`
        : "__p";
      return this.withEmitContext({ currentPlaceholderParam: n }, () => e(n));
    }
    emitCallExpression(e) {
      if (
        !this.isUserBinding("dbg") &&
        e.callee.kind === "Identifier" &&
        e.callee.name === "dbg"
      )
        return this.emitDbg(e.args);
      if (
        e.callee.kind === "Identifier" &&
        !this.isUserBinding(e.callee.name) &&
        e.callee.name in $t
      ) {
        this.effectImports.add("Schema");
        let i =
            e.args.length > 0
              ? this.emitExpression(e.args[0])
              : "Schema.Unknown",
          r = `${$t[e.callee.name]}(Schema.fromJsonString(${i}))`;
        if (e.args.length >= 2) {
          let s = this.emitExpression(e.args[1]);
          return `${r}(${s})`;
        }
        return r;
      }
      if (
        e.callee.kind === "MemberExpression" &&
        e.callee.property.name in $t
      ) {
        this.effectImports.add("Schema");
        let i = this.emitExpression(e.callee.object),
          r = `${$t[e.callee.property.name]}(Schema.fromJsonString(${i}))`;
        if (e.args.length >= 1) {
          let s = this.emitExpression(e.args[0]);
          return `${r}(${s})`;
        }
        return r;
      }
      if (
        e.callee.kind === "MemberExpression" &&
        (e.callee.object.kind === "Identifier" ||
          e.callee.object.kind === "UpperIdentifier") &&
        e.callee.object.name === "Option" &&
        (e.callee.property.name === "fromNullishOr" ||
          e.callee.property.name === "fromNullishOrElse")
      )
        return this.emitFromNullish(e.callee.property.name, e.args);
      if (
        e.callee.kind === "Identifier" &&
        (e.callee.name === "fromNullishOr" ||
          e.callee.name === "fromNullishOrElse") &&
        !this.isUserBinding(e.callee.name)
      )
        return this.emitFromNullish(e.callee.name, e.args);
      if (
        e.callee.kind === "Identifier" &&
        (e.callee.name === "parseInt" || e.callee.name === "parseFloat")
      )
        throw new N(
          `'${e.callee.name}()' is banned by the Effect style guide because it produces NaN on invalid input. Use 'Number.parse(s)' instead for total parsing returning Option<number>.`,
          e.callee.span,
        );
      if (
        (e.callee.kind === "UpperIdentifier" ||
          e.callee.kind === "Identifier") &&
        e.callee.name === "URL" &&
        !this.emitCtx.inTryContext
      )
        throw new N(
          "'URL(...)' is unsafe because URL constructors throw on malformed input. Guard it with 'js URL(...)', 'Result.try(() => URL(...))', or 'Option.try(() => URL(...))'.",
          e.callee.span,
        );
      if (
        e.callee.kind === "MemberExpression" &&
        (e.callee.object.kind === "Identifier" ||
          e.callee.object.kind === "UpperIdentifier") &&
        e.callee.object.name === "Option" &&
        e.callee.property.name === "try"
      )
        return (
          (this.needsOptionTry = !0),
          `optionTry(${e.args.map((r) => this.emitTryArgument(r)).join(", ")})`
        );
      if (
        e.callee.kind === "MemberExpression" &&
        (e.callee.object.kind === "Identifier" ||
          e.callee.object.kind === "UpperIdentifier") &&
        e.callee.object.name === "Result" &&
        e.callee.property.name === "try"
      )
        return (
          this.effectImports.add("Result"),
          `Result.try(${e.args.map((r) => this.emitTryArgument(r)).join(", ")})`
        );
      if (e.callee.kind === "MemberExpression") {
        let i = e.callee.property.name,
          r = An(e.callee.object),
          s =
            e.callee.object.kind === "Identifier" ||
            e.callee.object.kind === "UpperIdentifier"
              ? e.callee.object.name
              : null;
        if (
          (s === "Number" || s === "globalThis") &&
          (i === "parseInt" || i === "parseFloat")
        )
          throw new N(
            `'${s}.${i}()' is banned by the Effect style guide because it produces NaN on invalid input. Use 'Number.parse(s)' instead for total parsing returning Option<number>.`,
            e.callee.property.span,
          );
        if (
          (s === "JSON" || s === "globalThis") &&
          i === "parse" &&
          !this.emitCtx.inTryContext
        )
          throw new N(
            "'JSON.parse()' is unsafe because it throws on malformed input. Guard it with 'js JSON.parse(...)', 'Result.try(() => JSON.parse(...))', or use 'Schema.decodeUnknown'.",
            e.callee.property.span,
          );
        if ((s === "Math" || s === "globalThis") && i === "random")
          throw new N(
            "'Math.random()' is banned by the Effect style guide because it is unmanaged and non-deterministic. Use 'Random.next' or 'Random.nextIntBetween' instead.",
            e.callee.property.span,
          );
        if (
          (e.callee.object.kind === "Identifier" ||
            e.callee.object.kind === "UpperIdentifier") &&
          e.callee.object.name === "Object" &&
          hn.has(i)
        ) {
          let a = hn.get(i);
          throw new N(
            `'Object.${i}()' is banned by the Effect style guide. Use ${a} instead.`,
            e.callee.property.span,
          );
        }
        if (
          !(
            r !== null &&
            (r[0] === r[0].toUpperCase() || ht.has(r) || Te.has(r))
          ) &&
          !this.activeDraftParams.has(r ?? "") &&
          mn.has(i)
        ) {
          let a = mn.get(i);
          if (this.isTargetNativeCategory(e.callee.object, a.category, i))
            throw ["push", "pop", "shift", "unshift", "splice"].includes(i)
              ? new N(
                  `In-place mutation '.${i}()' is quarantined in FunkScript. Use '${a.replacement}(...)' or pipeline '${a.pipeline}' instead, or isolate mutable edits inside 'mut (draft) => { ... }'.`,
                  e.callee.property.span,
                )
              : new N(
                  `Native ${a.category} method '.${i}()' is banned by the Effect style guide. Use '${a.replacement}(...)' or pipeline '${a.pipeline}' instead.`,
                  e.callee.property.span,
                );
        }
        (e.callee.object.kind === "Identifier" ||
          e.callee.object.kind === "UpperIdentifier") &&
          Te.has(e.callee.object.name) &&
          this.effectImports.add(e.callee.object.name);
      }
      if (
        (e.callee.kind === "UpperIdentifier" ||
          e.callee.kind === "Identifier") &&
        (e.callee.name === "Map" || e.callee.name === "WeakMap") &&
        e.args.length === 1 &&
        !this.bindings.has(e.callee.name) &&
        !this.declaredTypeNames.has(e.callee.name)
      )
        return `new ${e.callee.name}(${this.emitExpression(e.args[0])} as any)`;
      if (this.options.constructorCalls?.has(e.callee.span.end.offset))
        return `new ${this.emitExpression(e.callee)}(${e.args.map((i) => this.emitExpression(i)).join(", ")})`;
      if (
        (e.callee.kind === "UpperIdentifier" ||
          e.callee.kind === "Identifier") &&
        gn.has(e.callee.name) &&
        !this.bindings.has(e.callee.name) &&
        !this.declaredTypeNames.has(e.callee.name)
      )
        return `new ${e.callee.name}(${e.args.map((i) => this.emitExpression(i)).join(", ")})`;
      if (
        e.callee.kind === "MemberExpression" &&
        gn.has(e.callee.property.name) &&
        e.callee.object.kind === "Identifier" &&
        (e.callee.object.name === "globalThis" ||
          e.callee.object.name === "window")
      )
        return `new ${this.emitExpression(e.callee)}(${e.args.map((i) => this.emitExpression(i)).join(", ")})`;
      if (
        (e.callee.kind === "UpperIdentifier" ||
          e.callee.kind === "Identifier") &&
        e.callee.name === "Brand"
      )
        return (
          this.effectImports.add("Schema"),
          `Schema.brand(${e.args.map((i) => this.emitExpression(i)).join(", ")})`
        );
      let n = this.emitCtx.inPipelineStage;
      return this.withEmitContext({ inPipelineStage: !1 }, () => {
        if (
          this.options.markPipelineSources &&
          !n &&
          e.callee.kind === "Identifier" &&
          e.args.length >= 1
        ) {
          let s = e.callee.name;
          if (
            s in ie ||
            (!this.bindings.has(s) && !this.userEffectBindings.has(s))
          ) {
            let o = this.emitExpression(e.args[0]),
              a = e.args.slice(1).map((p) => this.emitExpression(p)),
              c = `__funkscriptDirectCall(${e.span.start.offset}, ${o})`;
            return `${s}(${[c, ...a].join(", ")})`;
          }
        }
        if (this.options.directCallResolutions?.has(e.span.start.offset)) {
          let s = this.options.directCallResolutions.get(e.span.start.offset);
          return (
            ir(s.module) && this.effectImports.add(s.module),
            `${`${s.module}.${s.method ?? e.callee.name}`}(${e.args.map((a) => this.emitExpression(a)).join(", ")})`
          );
        }
        e.callee.kind === "Identifier" &&
          !this.bindings.has(e.callee.name) &&
          ke.has(e.callee.name) &&
          this.esToolkitImports.add(e.callee.name);
        let i = this.emitExpression(e.callee);
        return `${this.options.markCallCallees && !n ? `__funkscriptCallCallee(${e.callee.span.end.offset}, ${i})` : i}(${e.args
          .map((s) => {
            let o = this.emitExpression(s);
            return this.options.forwardNullArguments?.has(s.span.start.offset)
              ? (this.effectImports.add("Option"), `Option.getOrNull(${o})`)
              : this.options.forwardOptionalArguments?.has(s.span.start.offset)
                ? (this.effectImports.add("Option"),
                  `Option.getOrUndefined(${o})`)
                : this.options.markCallArguments
                  ? `__funkscriptCallArgument(${s.span.start.offset}, ${o})`
                  : o;
          })
          .join(", ")})`;
      });
    }
    emitPipelineExpression(e) {
      this.effectImports.add("pipe");
      let n = new gt({
          bindings: this.bindings,
          pipelineCompanions: this.options.pipelineCompanions,
          allowAmbiguousPipeline: this.options.allowAmbiguousPipeline,
          isUserBinding: (p) => this.isUserBinding(p),
          effectImports: this.effectImports,
          esToolkitImports: this.esToolkitImports,
          requireDecodeUnknown: () => {
            this.needsDecodeUnknown = !0;
          },
        }),
        i = [],
        r = e,
        s = !1;
      for (; r.kind === "PipelineExpression";) {
        if ((i.unshift(r.right), r.deferred)) {
          ((s = !0), (r = r.left));
          break;
        }
        r = r.left;
      }
      i.unshift(r);
      let o = n.inferPipelineCompanion(i[0]),
        a = i.map((p, u) =>
          u === 0
            ? this.withEmitContext({ inPipelineStage: !1 }, () => {
                let d = this.emitExpression(p),
                  l = s ? `() => (${d})` : d;
                return this.options.markPipelineSources
                  ? `__funkscriptPipelineSource(${p.span.start.offset}, ${l})`
                  : l;
              })
            : this.withEmitContext({ inPipelineStage: !0 }, () => {
                if (
                  u === 1 &&
                  s &&
                  p.kind === "Identifier" &&
                  [
                    "sync",
                    "suspend",
                    "promise",
                    "try",
                    "tryPromise",
                    "failSync",
                  ].includes(p.name) &&
                  !this.isUserBinding(p.name)
                )
                  return (
                    this.effectImports.add("Effect"),
                    p.name === "try" || p.name === "tryPromise"
                      ? `(__thunk) => Effect.${p.name}(__thunk)`
                      : `Effect.${p.name}`
                  );
                if (
                  u === 1 &&
                  s &&
                  p.kind === "MemberExpression" &&
                  p.object.kind === "UpperIdentifier" &&
                  p.object.name === "Effect" &&
                  (p.property.name === "try" ||
                    p.property.name === "tryPromise")
                )
                  return (
                    this.effectImports.add("Effect"),
                    `(__thunk) => Effect.${p.property.name}(__thunk)`
                  );
                if (p.kind === "MatchExpression" && p.isCatch)
                  return this.emitMatchExpression(p);
                if (p.kind === "MutBlockExpression")
                  return (
                    (this.needsMutative = !0),
                    `(__mutInput) => create(__mutInput, ${this.emitMutativeRecipe(p)})`
                  );
                if (
                  !this.isUserBinding("fromNullishOr") &&
                  p.kind === "Identifier" &&
                  p.name === "fromNullishOr"
                )
                  return this.emitFromNullish("fromNullishOr");
                if (
                  !this.isUserBinding("fromNullishOrElse") &&
                  p.kind === "CallExpression" &&
                  p.callee.kind === "Identifier" &&
                  p.callee.name === "fromNullishOrElse"
                )
                  return this.emitFromNullish("fromNullishOrElse", p.args);
                if (!this.isUserBinding("dbg")) {
                  if (p.kind === "Identifier" && p.name === "dbg")
                    return this.emitDbg(void 0, !0);
                  if (
                    p.kind === "CallExpression" &&
                    p.callee.kind === "Identifier" &&
                    p.callee.name === "dbg"
                  )
                    return this.emitDbg(p.args, !0);
                }
                if (this.options.stageResolutions?.has(p.span.start.offset)) {
                  let m = this.options.stageResolutions.get(
                    p.span.start.offset,
                  );
                  if (
                    (ir(m.module) && this.effectImports.add(m.module),
                    m.module === "Effect" &&
                      (m.method === "retry" ||
                        (p.kind === "CallExpression" &&
                          p.callee.name === "retry")))
                  ) {
                    let f = n.resolvePipelineStage(p, "Effect");
                    return this.emitExpression(f);
                  }
                  if (p.kind === "Identifier" || p.kind === "UpperIdentifier")
                    return `${m.module}.${m.method ?? p.name}`;
                  if (p.kind === "CallExpression") {
                    let f = p.callee;
                    m.module === "Schema" &&
                      (m.method === "decode" ||
                        (!m.method && f.name === "decode")) &&
                      (this.needsDecodeUnknown = !0);
                    let h =
                        m.module === "Schema" &&
                        (m.method === "decode" ||
                          (!m.method && f.name === "decode"))
                          ? "decodeUnknown"
                          : (m.method ?? f.name),
                      g = `${m.module}.${h}`;
                    if (n.hasPlaceholder(p))
                      return this.withPlaceholderParam((k) => {
                        let S = p.args
                          .map(($) => this.emitExpression($))
                          .join(", ");
                        return `(${k}) => ${g}(${S})`;
                      });
                    let E = p.args
                      .map((k) => this.emitExpression(k))
                      .join(", ");
                    return `${g}(${E})`;
                  }
                }
                n.assertPipelineStageIsNotAmbiguous(p, o);
                let d = n.resolvePipelineStage(p, o);
                return (
                  ((p.kind === "Identifier" &&
                    (p.name === "js" ||
                      p.name === "runPromise" ||
                      p.name === "runSync")) ||
                    (p.kind === "CallExpression" &&
                      p.callee.kind === "Identifier" &&
                      (p.callee.name === "runPromise" ||
                        p.callee.name === "runSync") &&
                      p.args.length === 0)) &&
                    (o = void 0),
                  n.hasPlaceholder(d)
                    ? this.withPlaceholderParam((m) => {
                        let f = this.emitExpression(d),
                          h = d.kind === "RecordExpression" ? `(${f})` : f;
                        return `(${m}) => ${h}`;
                      })
                    : u === 1 && p.kind === "MatchExpression" && !p.isCatch
                      ? this.emitMatchExpression(
                          p,
                          this.getTypeNodeForExpression(i[0]),
                          i[0],
                        )
                      : this.emitExpression(d)
                );
              }),
        );
      return `pipe(
  ${(this.options.markPipelineSources
    ? a.map((p, u) =>
        u === 0
          ? p
          : `(__funkscriptPipelineValue) => __funkscriptPipelineStage(${i[u].span.start.offset}, ${p}, __funkscriptPipelineValue)`,
      )
    : a
  ).join(`,
  `)}
)`;
    }
    canEmitGenericTaggedUnion(e) {
      return e.body.kind !== "TaggedUnionSchema" ||
        !e.typeParams?.length ||
        this.recursiveTaggedUnions.has(e.id.name) ||
        this.unsafeSchemaBinding ||
        this.declaredTypeNames.has("Schema") ||
        this.bindings.has("Schema")
        ? !1
        : kt(e);
    }
    isUserBinding(e) {
      return (
        this.bindings.has(e) ||
        this.userImportBindings.has(e) ||
        this.userEffectBindings.has(e) ||
        this.userEsToolkitBindings.has(e) ||
        this.declaredTypeNames.has(e) ||
        this.parameterScopes.some((n) => n.has(e))
      );
    }
    isImportedNamespace(e) {
      return (
        this.moduleNamespaceBindings.has(e) &&
        !this.bindings.has(e) &&
        !this.parameterScopes.some((n) => n.has(e)) &&
        !this.localBindingScopes.some((n) => n.has(e))
      );
    }
    emitBinaryExpression(e) {
      let n = (o) => {
          let a = this.emitExpression(o);
          return o.kind === "FunctionExpression" ? `(${a})` : a;
        },
        i = n(e.left),
        r = n(e.right);
      e.operator === "+" &&
        e.left.kind === "BinaryExpression" &&
        e.left.operator === "+" &&
        i.startsWith("(") &&
        i.endsWith(")") &&
        (i = i.slice(1, -1));
      let s = (o, a) =>
        this.options.markBooleanOperands
          ? `__funkscriptBooleanOperand(${o.span.start.offset}, ${JSON.stringify(e.operator)}, ${a})`
          : a;
      switch (e.operator) {
        case "and":
          return `(${s(e.left, i)} && ${s(e.right, r)})`;
        case "or":
          return `(${s(e.left, i)} || ${s(e.right, r)})`;
        case "@=":
          if (this.isPrimitive(e.left) || this.isPrimitive(e.right))
            throw new Error(
              "Reference identity operator '@=' cannot be used with primitive values; use '#=' or '#!' for value equality",
            );
          return (
            (this.needsReferenceEquality = !0),
            `referenceEquals(${i}, ${r})`
          );
        case "@!":
          if (this.isPrimitive(e.left) || this.isPrimitive(e.right))
            throw new Error(
              "Reference identity operator '@!' cannot be used with primitive values; use '#=' or '#!' for value equality",
            );
          return (
            (this.needsReferenceEquality = !0),
            `(!referenceEquals(${i}, ${r}))`
          );
        case "#=":
          return this.isPrimitive(e.left) || this.isPrimitive(e.right)
            ? `(${i} === ${r})`
            : (this.effectImports.add("Equal"), `Equal.equals(${i}, ${r})`);
        case "#!":
          return this.isPrimitive(e.left) || this.isPrimitive(e.right)
            ? `(${i} !== ${r})`
            : (this.effectImports.add("Equal"), `(!Equal.equals(${i}, ${r}))`);
        case "<":
        case "<=":
        case ">":
        case ">=": {
          if (!this.options.markNumericComparisonOperands)
            return `(${i} ${e.operator} ${r})`;
          let o = (a, c) =>
            `__funkscriptNumericOperand(${c}, ${JSON.stringify(e.operator)}, ${a})`;
          return `(${o(i, e.left.span.start.offset)} ${e.operator} ${o(r, e.right.span.start.offset)})`;
        }
        default:
          return `(${i} ${e.operator} ${r})`;
      }
    }
    emitUnaryExpression(e) {
      let n = this.emitExpression(e.argument);
      return e.operator === "not" ? `(!${n})` : `(-${n})`;
    }
    emitInTryContext(e) {
      return e.kind === "FunctionExpression"
        ? this.withEmitContext({ pendingTryThunk: !0 }, () =>
            this.emitExpression(e),
          )
        : this.withEmitContext({ inTryContext: !0 }, () =>
            this.emitExpression(e),
          );
    }
    emitTryArgument(e) {
      return e.kind === "RecordExpression"
        ? this.withEmitContext({ pendingTryRecord: !0 }, () =>
            this.emitExpression(e),
          )
        : this.emitInTryContext(e);
    }
    emitRecordExpression(e) {
      let n = this.emitCtx.pendingTryRecord;
      return this.withEmitContext({ pendingTryRecord: !1 }, () => {
        if (e.entries.some((o) => o.kind === "DotPathEntry")) {
          this.needsMutative = !0;
          let o = e.entries.find((p) => p.kind === "SpreadEntry"),
            a = o && "argument" in o ? this.emitExpression(o.argument) : "{}",
            c = e.entries
              .filter((p) => p.kind !== "SpreadEntry")
              .map((p) =>
                p.kind === "DotPathEntry"
                  ? `  draft.${p.path.map((u) => u.name).join(".")} = ${this.emitExpression(p.value)};`
                  : p.kind === "FieldEntry"
                    ? `  draft${/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(p.key.name) ? `.${p.key.name}` : `[${JSON.stringify(p.key.name)}]`} = ${this.emitExpression(p.value)};`
                    : `  draft.${p.key.name} = ${p.key.name};`,
              ).join(`
`);
          return `create(${a}, (draft) => {
${c}
})`;
        }
        let r = new Set([
          "_tag",
          "type",
          "kind",
          "status",
          "code",
          "tag",
          "ok",
          "state",
        ]);
        return `{ ${e.entries
          .map((o) => {
            if (o.kind === "SpreadEntry")
              return `...${this.emitExpression(o.argument)}`;
            if (o.kind === "FieldEntry" || o.kind === "ShorthandEntry") {
              let a = o.key.name,
                c = o.kind === "FieldEntry" ? o.value : o.key,
                p;
              return (
                n && a === "try"
                  ? (p = this.emitInTryContext(c))
                  : (p = this.emitExpression(c)),
                this.options.forwardNullProperties?.has(c.span.start.offset)
                  ? (this.effectImports.add("Option"),
                    `[${JSON.stringify(a)}]: Option.getOrNull(${p})`)
                  : this.options.forwardOptionalProperties?.has(
                        c.span.start.offset,
                      )
                    ? (this.effectImports.add("Option"),
                      `...((__value: import("effect").Option.Option<any>) => Option.isSome(__value) ? { [${JSON.stringify(a)}]: __value.value } : {})(${p})`)
                    : (this.options.markCallArguments &&
                        (p = `__funkscriptCallArgument(${c.span.start.offset}, ${p})`),
                      c.kind === "BooleanLiteral"
                        ? (p = `${p} as const`)
                        : (c.kind === "StringLiteral" ||
                            c.kind === "NumberLiteral") &&
                          r.has(a) &&
                          (p = `${p} as const`),
                      o.kind === "ShorthandEntry" &&
                      !this.options.markCallArguments
                        ? a
                        : `${U(a)}: ${p}`)
              );
            }
            return "";
          })
          .join(", ")} }`;
      });
    }
    emitNamedEffectFunction(e, n) {
      return this.emitFunctionExpression(e, n);
    }
    emitFunctionExpression(e, n) {
      let i = this.emitCtx.pendingTryThunk,
        r = new Set(this.primitiveIdentifiers);
      try {
        return this.withEmitContext(
          {
            pendingTryThunk: !1,
            inTryContext: i,
            inPipelineStage: !1,
            currentPlaceholderParam: null,
          },
          () => {
            for (let l of e.params) {
              let m = this.isPrimitiveType(l.typeAnnotation);
              for (let f of this.collectBindingNames(l.name))
                m
                  ? this.primitiveIdentifiers.add(f)
                  : this.primitiveIdentifiers.delete(f);
            }
            let s = e.params
                .map((l, m) => {
                  let f = l.isRest ? "..." : "",
                    h = this.emitBindingTarget(l.name);
                  if (l.name.kind === "RecordPattern") {
                    let k = l.typeAnnotation;
                    k?.kind === "TypeReferenceNode" &&
                      (k = this.getRecordTypeNode(k.name.name));
                    let S =
                      k?.kind === "RecordTypeNode"
                        ? ue(k, ($) => this.getRecordTypeNode($))
                        : void 0;
                    J(l.name, S) && (h = `$funkscriptParam${m}`);
                  }
                  let g = "";
                  l.typeAnnotation &&
                    (g = `: ${this.emitTypeNode(l.typeAnnotation)}`);
                  let E = l.defaultValue
                    ? ` = ${this.emitExpression(l.defaultValue)}`
                    : "";
                  return `${f}${h}${g}${E}`;
                })
                .join(", "),
              o = this.emitTypeParameters(e.typeParams, !0),
              a = e.returnType ? `: ${this.emitTypeNode(e.returnType)}` : "",
              c = new Map(),
              p = [];
            if (
              (e.params.forEach((l, m) => {
                if (l.name.kind === "RecordPattern") {
                  let $ = l.typeAnnotation;
                  $?.kind === "TypeReferenceNode" &&
                    ($ = this.getRecordTypeNode($.name.name));
                  let T =
                    $?.kind === "RecordTypeNode"
                      ? ue($, (y) => this.getRecordTypeNode(y))
                      : void 0;
                  J(l.name, T) &&
                    p.push(
                      ...Ae({
                        pat: l.name,
                        basePath: `$funkscriptParam${m}`,
                        fieldsMap: T,
                        emitBindingTarget: (y) => this.emitBindingTarget(y),
                        addEffectImport: (y) => this.effectImports.add(y),
                        indent: "  ",
                        onRecordBinding: (y, w) => {
                          c.set(y, w);
                        },
                      }),
                    );
                  return;
                }
                if (l.name.kind !== "Identifier") return;
                let f = l.name.name,
                  h = l.typeAnnotation;
                if (this.isHtmlPropsType(h)) {
                  c.set(f, void 0);
                  return;
                }
                let g =
                  h?.kind === "TypeReferenceNode"
                    ? this.getRecordTypeNode(h.name.name)
                    : h;
                if (g?.kind !== "RecordTypeNode") {
                  c.set(f, void 0);
                  return;
                }
                let E = g.fields,
                  k = ($) => {
                    if ($.kind !== "RecordTypeNode") return;
                    let T = new Map();
                    for (let y of $.fields) {
                      let w = k(y.typeAnnotation);
                      T.set(y.name.name, { optional: !!y.optional, fields: w });
                    }
                    return [...T.values()].some((y) => y.optional || y.fields)
                      ? T
                      : void 0;
                  };
                if (
                  !E.some(
                    ($) => $.optional || $.defaultValue || k($.typeAnnotation),
                  )
                ) {
                  c.set(f, void 0);
                  return;
                }
                let S = new Map();
                (E.forEach(($, T) => {
                  let y = $.defaultValue ? `$funkscriptField${m}_${T}` : void 0;
                  if ($.defaultValue) {
                    let F = new Set(this.collectBindingNames(e.params[m].name)),
                      B = new Set(
                        e.params
                          .slice(m + 1)
                          .flatMap((A) => this.collectBindingNames(A.name)),
                      );
                    this.validateRecordDefault($.defaultValue, F, B);
                    let x = `$funkscriptFieldRaw${m}_${T}`;
                    (p.push(`  const ${x} = ${f}.${$.name.name};`),
                      p.push(
                        `  const ${y} = ${x} === undefined ? ${this.emitExpression($.defaultValue)} : ${x};`,
                      ));
                  }
                  let w = k($.typeAnnotation);
                  S.set($.name.name, {
                    optional: !!$.optional,
                    defaultBinding: y,
                    fields: w,
                  });
                }),
                  c.set(f, S));
              }),
              e.body.kind === "BlockStatement")
            ) {
              for (let l of e.body.statements)
                if (!(
                  l.kind !== "BindingDeclaration" ||
                  l.isMut ||
                  l.isJs ||
                  !("name" in l.id) ||
                  c.has(l.id.name)
                )) {
                  if (l.init.kind === "Identifier") {
                    let m = c.get(l.init.name);
                    if (!m || [...m.values()].some((f) => f.defaultBinding))
                      continue;
                    c.set(l.id.name, m);
                  } else if (l.init.kind === "RecordExpression") {
                    let m = new Map(),
                      f = !1;
                    for (let h of l.init.entries)
                      if (h.kind === "SpreadEntry") {
                        if (h.argument.kind === "Identifier") {
                          let g = c.get(h.argument.name);
                          if (g)
                            for (let [E, k] of g)
                              (k.optional && (f = !0),
                                m.set(E, {
                                  optional: k.optional,
                                  defaultBinding: void 0,
                                  fields: k.fields,
                                }));
                        }
                      } else if (
                        h.kind === "FieldEntry" ||
                        h.kind === "ShorthandEntry"
                      ) {
                        let g = h.key.name;
                        g &&
                          m.set(g, {
                            optional: !1,
                            defaultBinding: void 0,
                            fields: void 0,
                          });
                      }
                    f && c.set(l.id.name, m);
                  }
                }
            }
            let u = [],
              d = [];
            for (let l of e.params) {
              if (l.name.kind === "RecordPattern") {
                let m = l.typeAnnotation;
                m?.kind === "TypeReferenceNode" &&
                  (m = this.getRecordTypeNode(m.name.name));
                let f =
                  m?.kind === "RecordTypeNode"
                    ? ue(m, (h) => this.getRecordTypeNode(h))
                    : void 0;
                if (J(l.name, f)) {
                  let h = (g, E, k, S = !1) => {
                    for (let $ of g.fields) {
                      if ($.isRest) {
                        (u.push([$.key.name, S]), d.push([$.key.name, void 0]));
                        continue;
                      }
                      let T = E?.get($.key.name),
                        y = S || T?.optional === !0,
                        w =
                          k?.kind === "RecordTypeNode"
                            ? k.fields.find((F) => F.name.name === $.key.name)
                                ?.typeAnnotation
                            : void 0;
                      if ($.pattern?.kind === "RecordPattern") {
                        let F = w;
                        (F?.kind === "TypeReferenceNode" &&
                          (F = this.getRecordTypeNode(F.name.name)),
                          h($.pattern, T?.fields, F, y));
                      } else if ($.pattern?.kind === "ArrayPattern") {
                        let F =
                          w?.kind === "ArrayTypeNode" ? w.elementType : void 0;
                        for (let B of $.pattern.elements)
                          for (let x of this.collectBindingNames(B))
                            (u.push([x, y]), d.push([x, F]));
                      } else {
                        let F =
                          $.pattern?.kind === "VariablePattern"
                            ? $.pattern.name.name
                            : $.key.name;
                        (u.push([F, y]), d.push([F, w]));
                      }
                    }
                  };
                  h(l.name, f, m);
                  continue;
                }
              }
              for (let m of this.collectBindingNames(l.name))
                (u.push([m, !1]), d.push([m, l.typeAnnotation]));
            }
            (this.parameterScopes.push(new Map(u)),
              this.variableTypeScopes.push(new Map(d)),
              this.recordScopes.push(c),
              this.localBindingScopes.push(
                Je(e.body.kind === "BlockStatement" ? e.body.statements : []),
              ));
            try {
              if (n && (e.params.some((m) => m.defaultValue) || p.length > 0)) {
                let m = this.emitFunctionBody(e.body),
                  f = p.length
                    ? `${p.join(`
`)}
`
                    : "";
                return `${o}(${s})${a} => {
${f}  return Effect.fn(${JSON.stringify(n)})(() => {
  ${C(m, 2)}
  })();
}`;
              }
              let l;
              if (e.body.kind === "BlockStatement" || p.length) {
                let m = this.emitFunctionBody(e.body);
                l = `${o}(${s})${a} => {
${[...p, m].filter(Boolean).join(`
`)}
}`;
              } else
                l = `${o}(${s})${a} => ${this.emitArrowExpression(e.body)}`;
              return n ? `Effect.fn(${JSON.stringify(n)})(${l})` : l;
            } finally {
              (this.localBindingScopes.pop(),
                this.recordScopes.pop(),
                this.parameterScopes.pop(),
                this.variableTypeScopes.pop());
            }
          },
        );
      } finally {
        this.primitiveIdentifiers = r;
      }
    }
    emitFunctionBody(e) {
      if (e.kind === "BlockStatement") {
        let i = e.statements.map((o) => "  " + this.emitStatement(o)).join(`
`),
          s =
            e.finalExpression &&
            (e.finalExpression.kind === "Identifier" ||
              e.finalExpression.kind === "UpperIdentifier") &&
            e.finalExpression.name === "Void"
              ? "  return;"
              : e.finalExpression
                ? `  return ${this.indentReturnedExpression(e.finalExpression)};`
                : "";
        return i && s
          ? `${i}
${s}`
          : i || s || "";
      }
      return (e.kind === "Identifier" || e.kind === "UpperIdentifier") &&
        e.name === "Void"
        ? "  return;"
        : `  return ${this.indentReturnedExpression(e)};`;
    }
    indentReturnedExpression(e) {
      let n = this.emitExpression(e);
      return e.kind === "PipelineExpression" || e.kind === "MatchExpression"
        ? C(n, 2)
        : n;
    }
    emitArrowExpression(e) {
      return tr(this, e);
    }
    emitIndexTarget(e) {
      return Tt(this, e);
    }
    emitStatement(e) {
      return Nn(this, e);
    }
    emitWhenStatement(e, n = !1) {
      return St(this, e, n);
    }
    emitMatchExpression(e, n, i) {
      return new ft({
        emitExpression: (r) => this.emitExpression(r),
        emitFunctionBody: (r) => this.emitFunctionBody(r),
        emitArrowExpression: (r) => this.emitArrowExpression(r),
        emitBindingTarget: (r) => this.emitBindingTarget(r),
        emitStringLiteral: (r) => this.emitStringLiteral(r),
        recordField: (r) => this.recordField(r),
        recordFields: (r) => this.recordFields(r),
        getRecordTypeNode: (r) => this.getRecordTypeNode(r),
        getVariantFields: (r) => this.variantFields.get(r),
        isTaggedUnionVariant: (r, s) =>
          this.taggedUnionVariants.get(r)?.has(s) ?? !1,
        recordContracts: this.recordContracts,
        isOptionalParameter: (r) => this.isOptionalParameter(r),
        isOptionalValue: (r) => this.isOptionalValue(r),
        addEffectImport: (r) => this.addEffectImport(r),
        getTypeNodeForExpression: (r) => this.getTypeNodeForExpression(r),
        emitTaggedMatch: (r, s, o, a) =>
          Ii(
            {
              taggedUnionVariants: this.taggedUnionVariants,
              taggedUnionParameters: this.taggedUnionParameters,
              localBindingScopes: this.localBindingScopes,
              importedTaggedUnionNames: this.importedTaggedUnionNames,
              getTypeNodeForExpression: (c) => this.getTypeNodeForExpression(c),
              parameterScopes: this.parameterScopes,
              bindings: this.bindings,
              importedTaggedFactories: this.importedTaggedFactories,
              collectBindingNames: (c) => this.collectBindingNames(c),
              emitExpression: (c) => this.emitExpression(c),
              emitTypeParameters: (c, p) => this.emitTypeParameters(c, p),
            },
            r,
            s,
            o,
            a,
          ),
        requireTsPattern: () => {
          this.needsTsPattern = !0;
        },
        enterOptionalPayload: (r, s, o, a) => {
          (this.recordScopes.push(new Map([[r, s]])),
            this.parameterScopes.push(new Map([[r, !1]])),
            this.variableTypeScopes.push(new Map([[r, a]])));
        },
        leaveOptionalPayload: () => {
          (this.variableTypeScopes.pop(),
            this.parameterScopes.pop(),
            this.recordScopes.pop());
        },
        enterOptionalRecordPattern: (r, s, o, a) => {
          let c = new Map(),
            p = new Map(),
            u = new Map(),
            d;
          if (a?.kind === "RecordTypeNode") d = a.fields;
          else if (a?.kind === "TypeReferenceNode") {
            let m =
              this.getRecordTypeNode(a.name.name) ??
              this.recordContracts.get(a.name.name);
            m?.kind === "RecordTypeNode" && (d = m.fields);
          }
          let l = (m, f, h) => {
            for (let g of m.fields) {
              if (g.isRest) {
                p.set(g.key.name, !1);
                continue;
              }
              if (g.pattern?.kind === "WildcardPattern") continue;
              let E = f?.get(g.key.name),
                k = E?.optional === !0,
                S = h?.find(($) => $.name.name === g.key.name)?.typeAnnotation;
              if (g.pattern?.kind === "RecordPattern") {
                let $;
                if (S?.kind === "RecordTypeNode") $ = S.fields;
                else if (S?.kind === "TypeReferenceNode") {
                  let T =
                    this.getRecordTypeNode(S.name.name) ??
                    this.recordContracts.get(S.name.name);
                  T?.kind === "RecordTypeNode" && ($ = T.fields);
                }
                l(g.pattern, E?.fields, $);
              } else {
                let $ =
                  g.pattern?.kind === "VariablePattern"
                    ? g.pattern.name.name
                    : g.key.name;
                (p.set($, k),
                  E?.fields && c.set($, E.fields),
                  S &&
                    (k
                      ? u.set($, {
                          kind: "TypeReferenceNode",
                          name: {
                            kind: "Identifier",
                            name: "Option",
                            span: g.span,
                          },
                          typeArgs: [S],
                          span: g.span,
                        })
                      : u.set($, S)));
              }
            }
          };
          (l(r, s, d),
            this.recordScopes.push(c),
            this.parameterScopes.push(p),
            this.variableTypeScopes.push(u));
        },
        leaveOptionalRecordPattern: () => {
          (this.variableTypeScopes.pop(),
            this.parameterScopes.pop(),
            this.recordScopes.pop());
        },
      }).emitMatchExpression(e, n, i);
    }
    emitEffectBlockExpression(e) {
      this.localBindingScopes.push(Je(e.body));
      try {
        return Rn(this, e);
      } finally {
        this.localBindingScopes.pop();
      }
    }
    emitParBlockExpression(e) {
      return Pn(this, e);
    }
    emitEffectCall(e) {
      return Se(this, e);
    }
    emitTypeParameters(e, n = !1) {
      return Xi(this, e, n);
    }
    emitTypeNode(e) {
      return Hi(this, e);
    }
    emitJsxElement(e) {
      return dn(this, e);
    }
    emitJsxSelfClosingElement(e) {
      return un(this, e);
    }
    emitJsxTagName(e) {
      return We(e);
    }
    emitJsxAttribute(e) {
      return dt(this, e);
    }
    emitJsxExpressionContainer(e) {
      return on(this, e);
    }
    emitJsxText(e) {
      return pn(e);
    }
    emitJsxChild(e) {
      return cn(this, e);
    }
  };
function rr() {
  throw new Error(
    "Pipeline style conversion is not supported in the browser playground.",
  );
}
var Nt = class {
  constructor(e) {
    this.context = e;
  }
  context;
  formatJsxAttribute(e, n) {
    if (e.kind === "JSXSpreadAttribute")
      return `{...${this.context.formatExpression(e.argument, n)}}`;
    let i = e.name.name;
    return e.value === void 0
      ? i
      : e.value.kind === "StringLiteral"
        ? `${i}=${this.context.formatStringLiteral(e.value)}`
        : e.value.kind === "JSXExpressionContainer"
          ? `${i}=${this.formatJsxExpressionContainer(e.value.expression, e.value.span, n)}`
          : `${i}=${this.formatJsxExpressionContainer(e.value, e.value.span, n)}`;
  }
  formatJsxExpressionContainer(e, n, i) {
    let r = n.start.line === n.end.line;
    r &&
      this.context.setInlinePipelineDepth(
        this.context.getInlinePipelineDepth() + 1,
      );
    try {
      return `{${this.context.formatExpression(e, i)}}`;
    } finally {
      r &&
        this.context.setInlinePipelineDepth(
          this.context.getInlinePipelineDepth() - 1,
        );
    }
  }
  formatJsxOpeningTag(e, n, i, r, s, o) {
    if (e === "") return o ? "< />" : "<>";
    let a = o ? "/>" : ">";
    if (n.length === 0) return o ? `<${e} />` : `<${e}>`;
    let c = s + this.context.getIndentSize(),
      p = n.map((f) => this.formatJsxAttribute(f, c));
    if (!(
      r > i ||
      p.some((f) =>
        f.includes(`
`),
      )
    ))
      return o ? `<${e} ${p.join(" ")} />` : `<${e} ${p.join(" ")}>`;
    let d = this.context.spaces(c),
      l = this.context.spaces(s),
      m = p.map((f) => `${d}${f}`).join(`
`);
    return `<${e}
${m}
${l}${a}`;
  }
  formatJsxSelfClosingElement(e, n = 0) {
    let i = oe(e.name);
    return this.formatJsxOpeningTag(
      i,
      e.attributes,
      e.span.start.line,
      e.span.end.line,
      n,
      !0,
    );
  }
  formatJsxChild(e, n) {
    switch (e.kind) {
      case "JSXText":
        return e.value;
      case "JSXExpressionContainer":
        return this.formatJsxExpressionContainer(e.expression, e.span, n);
      case "JSXElement":
        return this.formatJsxElement(e, n);
      case "JSXSelfClosingElement":
        return this.formatJsxSelfClosingElement(e, n);
    }
  }
  getJsxChildLineGap(e, n) {
    if (e.kind === "JSXText") {
      let r = (e.raw ?? e.value).match(/((?:\r?\n\s*)+)$/);
      if (!r) return 0;
      let s = (r[1].match(/\n/g) ?? []).length;
      return Math.max(1, s);
    }
    if (n.kind === "JSXText") {
      let r = (n.raw ?? n.value).match(/^((?:\s*\r?\n)+)/);
      if (!r) return 0;
      let s = (r[1].match(/\n/g) ?? []).length;
      return Math.max(1, s);
    }
    return Math.max(0, n.span.start.line - e.span.end.line);
  }
  formatJsxElement(e, n = 0) {
    let i = oe(e.openingElement.name),
      r = this.formatJsxOpeningTag(
        i,
        e.openingElement.attributes,
        e.openingElement.span.start.line,
        e.openingElement.span.end.line,
        n,
        !1,
      ),
      s = i === "" ? "</>" : `</${i}>`;
    if (e.children.length === 0) return `${r}${s}`;
    let o = n + this.context.getIndentSize(),
      a = e.children.map((f) => ({ node: f, text: this.formatJsxChild(f, o) }));
    if (!(
      e.span.end.line > e.span.start.line ||
      r.includes(`
`) ||
      a.some((f) =>
        f.text.includes(`
`),
      )
    ))
      return `${r}${a.map((f) => f.text).join("")}${s}`;
    let p = this.context.spaces(o),
      u = this.context.spaces(n),
      d = [],
      l = "",
      m = () => {
        l.length > 0 && (d.push(`${p}${l}`), (l = ""));
      };
    for (let f = 0; f < a.length; f++) {
      let h = a[f];
      if (f === 0) {
        l = h.text;
        continue;
      }
      let g = a[f - 1],
        E = this.getJsxChildLineGap(g.node, h.node);
      E === 0 &&
      !g.text.includes(`
`) &&
      !h.text.includes(`
`)
        ? (l += h.text)
        : (m(), E > 1 && d.push(""), (l = h.text));
    }
    return (
      m(),
      `${r}
${d.join(`
`)}
${u}${s}`
    );
  }
};
var sr = {
    or: { precedence: 1, associativity: "left" },
    and: { precedence: 2, associativity: "left" },
    "#=": { precedence: 4, associativity: "left" },
    "#!": { precedence: 4, associativity: "left" },
    "@=": { precedence: 4, associativity: "left" },
    "@!": { precedence: 4, associativity: "left" },
    "<": { precedence: 5, associativity: "left" },
    "<=": { precedence: 5, associativity: "left" },
    ">": { precedence: 5, associativity: "left" },
    ">=": { precedence: 5, associativity: "left" },
    "+": { precedence: 6, associativity: "left" },
    "-": { precedence: 6, associativity: "left" },
    "*": { precedence: 7, associativity: "left" },
    "/": { precedence: 7, associativity: "left" },
    "%": { precedence: 7, associativity: "left" },
    "**": { precedence: 8, associativity: "right" },
  },
  In = Object.fromEntries(
    Object.entries(sr).map(([t, e]) => [t, e.precedence]),
  ),
  ar = Object.fromEntries(
    Object.entries(sr).map(([t, e]) => [t, e.associativity]),
  );
function or(t) {
  return (
    typeof t == "object" &&
    t !== null &&
    "kind" in t &&
    typeof t.kind == "string"
  );
}
function pr(t, e) {
  let n = (i, r, s) => {
    if (!i || typeof i != "object") return;
    if (Array.isArray(i)) {
      for (let a = 0; a < i.length; a++) n(i[a], r, s);
      return;
    }
    let o = or(i) ? i : r;
    if (!(or(i) && e(i, r, s) === !1))
      for (let [a, c] of Object.entries(i))
        a !== "span" && c && typeof c == "object" && n(c, o, a);
  };
  n(t);
}
function Pt(t) {
  let e = [],
    n = !1,
    i = !1,
    r = !1,
    s = 1,
    o = 1,
    a = !1,
    c = [];
  for (let p = 0; p < t.length; p++) {
    let u = t[p];
    if (
      u ===
      `
`
    ) {
      (s++, (o = 1), (a = !1));
      continue;
    }
    if (n) {
      (r
        ? (r = !1)
        : u === "\\"
          ? (r = !0)
          : u === '"'
            ? ((n = !1),
              c.length > 0 && c[c.length - 1] === "string" && c.pop())
            : u === "{" && (c.push("interpolation"), (n = !1)),
        o++);
      continue;
    }
    if (i) {
      (r
        ? (r = !1)
        : u === "\\"
          ? (r = !0)
          : u === "`"
            ? ((i = !1),
              c.length > 0 && c[c.length - 1] === "template" && c.pop())
            : u === "$" && t[p + 1] === "{"
              ? (c.push("template_interpolation"), (i = !1), p++, o++)
              : u === "{" && (c.push("template_interpolation"), (i = !1)),
        o++);
      continue;
    }
    if (u === '"') {
      ((n = !0), c.push("string"), (a = !0), o++);
      continue;
    }
    if (u === "`") {
      ((i = !0), c.push("template"), (a = !0), o++);
      continue;
    }
    if (u === "{") {
      (c.push("brace"), (a = !0), o++);
      continue;
    }
    if (u === "}" && c.length > 0) {
      let d = c[c.length - 1];
      if (d === "brace") {
        (c.pop(), (a = !0), o++);
        continue;
      }
      if (d === "interpolation") {
        (c.pop(), (n = !0), o++);
        continue;
      }
      if (d === "template_interpolation") {
        (c.pop(), (i = !0), o++);
        continue;
      }
    }
    if (u === "/" && t[p + 1] === "/") {
      let d = p;
      for (
        ;
        d < t.length &&
        t[d] !==
          `
` &&
        t[d] !== "\r";
      )
        d++;
      let l = t.slice(p, d).trimEnd(),
        m = l;
      if (l.startsWith("//")) {
        let f = l.slice(2);
        f.length > 0 && !f.startsWith(" ") && (m = "// " + f);
      }
      (e.push({ text: m, line: s, col: o, isTrailing: a }),
        (o += d - p),
        (p = d - 1));
      continue;
    }
    (u !== " " && u !== "	" && u !== "\r" && (a = !0), o++);
  }
  return e;
}
var Rt = class {
  constructor(e, n) {
    this.ast = e;
    ((this.comments = Pt(n)), this.attachComments());
  }
  ast;
  leadingComments = new Map();
  trailingComments = new Map();
  eofComments = [];
  comments;
  attachComments() {
    let e = [],
      n = [];
    pr(this.ast, (i) => {
      if (
        i.kind === "TsEscapeDeclaration" ||
        i.kind === "TsEscapeExpression" ||
        i.kind === "TsEscapeTypeNode" ||
        i.kind === "AsDeclaration"
      )
        return (n.push({ start: i.span.start.line, end: i.span.end.line }), !1);
      i.kind === "ImportDeclaration" &&
        i.span.end.line > i.span.start.line &&
        n.push({ start: i.span.start.line, end: i.span.end.line - 1 });
    });
    for (let i of this.comments)
      n.some((r) => i.line >= r.start && i.line <= r.end) ||
        (i.isTrailing ? this.trailingComments.set(i.line, i) : e.push(i));
    for (let i of e) {
      let r = this.findCommentTarget(this.ast, i.line);
      if (r) {
        let s = this.leadingComments.get(r);
        (s || ((s = []), this.leadingComments.set(r, s)), s.push(i));
      } else this.eofComments.push(i);
    }
  }
  findCommentTarget(e, n) {
    let i = this.getNodeChildren(e);
    if (!i || i.length === 0) return null;
    for (let r = 0; r < i.length; r++) {
      let s = i[r];
      if (!s || !("span" in s) || !s.span) continue;
      if (n <= s.span.start.line) return s;
      let o = this.findCommentTarget(s, n);
      if (o) return o;
    }
    return null;
  }
  getNodeChildren(e) {
    switch (e.kind) {
      case "Program":
        return e.body;
      case "ExportDeclaration":
        return [e.declaration];
      case "ExportDefaultDeclaration":
        return [e.expression];
      case "BindingDeclaration":
        return [e.init];
      case "SchemaDeclaration":
        return this.getNodeChildren(e.body);
      case "TsDerivedSchema":
        return [e.targetType];
      case "RecordSchema":
        return e.fields;
      case "TaggedUnionSchema":
        return e.variants;
      case "ImportedTsSchema":
        return e.typeArguments ?? [];
      case "ServiceDeclaration":
        return e.members;
      case "ErrorDeclaration":
        return e.fields;
      case "BlockStatement":
        return [
          ...e.statements,
          ...(e.finalExpression ? [e.finalExpression] : []),
        ];
      case "WhenStatement":
        return e.consequent ? [e.consequent] : [];
      case "EffectBlockExpression":
        return [...e.body, ...(e.finalExpression ? [e.finalExpression] : [])];
      case "MatchExpression":
        return e.arms;
      case "MatchArm":
        return [e.body];
      case "FunctionExpression":
        return e.body.kind === "BlockStatement"
          ? [
              ...e.body.statements,
              ...(e.body.finalExpression ? [e.body.finalExpression] : []),
            ]
          : [e.body];
      case "RecordExpression":
        return e.entries;
      case "ServiceLayerExpression":
        return [e.implementation];
      case "PipelineExpression": {
        let n = [],
          i = e;
        for (; i.kind === "PipelineExpression";)
          (n.unshift(i.right), (i = i.left));
        return (n.unshift(i), n);
      }
      default:
        return null;
    }
  }
};
var vn = new Set([...Object.keys(Ee), ...Object.keys(_e)]),
  Cn = class {
    constructor(e, n, i) {
      this.source = e;
      this.ast = n;
      ((this.indentSize = i?.indentSize ?? 2),
        (this.lineWidth = i?.lineWidth ?? 100));
      let r = new Rt(n, e);
      ((this.leadingComments = r.leadingComments),
        (this.trailingComments = r.trailingComments),
        (this.eofComments = r.eofComments),
        (this.jsxFormatter = new Nt(this)));
    }
    source;
    ast;
    indentSize;
    lineWidth;
    inlinePipelineDepth = 0;
    leadingComments = new Map();
    trailingComments = new Map();
    eofComments = [];
    jsxFormatter;
    getIndentSize() {
      return this.indentSize;
    }
    getInlinePipelineDepth() {
      return this.inlinePipelineDepth;
    }
    setInlinePipelineDepth(e) {
      this.inlinePipelineDepth = e;
    }
    spaces(e) {
      return " ".repeat(Math.max(0, e));
    }
    escapeStringPart(e) {
      return e
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"')
        .replace(/\n/g, "\\n")
        .replace(/\r/g, "\\r")
        .replace(/\t/g, "\\t")
        .replace(/\{/g, "\\{");
    }
    formatLeadingComments(e, n) {
      let i = this.leadingComments.get(e);
      if (!i || i.length === 0) return "";
      let r = [];
      for (let c = 0; c < i.length; c++) {
        let p = i[c];
        (c > 0 && p.line - i[c - 1].line > 1 && r.push(""),
          r.push(`${n}${p.text}`));
      }
      let s = i[i.length - 1],
        o = "span" in e ? e.span : void 0,
        a = o && o.start.line - s.line > 1;
      return (
        r.join(`
`) +
        `
` +
        (a
          ? `
`
          : "")
      );
    }
    getTrailingComment(e) {
      let n = this.trailingComments.get(e);
      return n ? (this.trailingComments.delete(e), `  ${n.text}`) : "";
    }
    format() {
      let e = [];
      for (let i = 0; i < this.ast.body.length; i++) {
        let r = this.ast.body[i],
          s = this.formatLeadingComments(r, ""),
          o = this.formatTopLevelDeclaration(r),
          a = this.getTrailingComment(r.span.end.line),
          c = `${s}${o}${a}`;
        e.push(c);
      }
      let n = "";
      for (let i = 0; i < e.length; i++)
        if (((n += e[i]), i < e.length - 1)) {
          let r = this.ast.body[i],
            s = this.ast.body[i + 1],
            o = r.kind === "ExportDeclaration" ? r.declaration : r,
            a = s.kind === "ExportDeclaration" ? s.declaration : s,
            c =
              o.kind === "ServiceDeclaration" ||
              (o.kind === "SchemaDeclaration" &&
                o.body.kind !== "TypeSignatureSchema" &&
                o.body.kind !== "TsDerivedSchema" &&
                o.body.kind !== "ImportedTsSchema") ||
              (o.kind === "BindingDeclaration" &&
                o.init.span &&
                o.init.span.end.line > o.init.span.start.line) ||
              (o.kind === "ExportDefaultDeclaration" &&
                o.expression.span &&
                o.expression.span.end.line > o.expression.span.start.line),
            p =
              a.kind === "ServiceDeclaration" ||
              (a.kind === "SchemaDeclaration" &&
                a.body.kind !== "TypeSignatureSchema" &&
                a.body.kind !== "TsDerivedSchema" &&
                a.body.kind !== "ImportedTsSchema") ||
              (a.kind === "BindingDeclaration" &&
                a.init.span &&
                a.init.span.end.line > a.init.span.start.line) ||
              (a.kind === "ExportDefaultDeclaration" &&
                a.expression.span &&
                a.expression.span.end.line > a.expression.span.start.line);
          c || p || s.span.start.line - r.span.end.line > 1
            ? (n += `

`)
            : (n += `
`);
        }
      return (
        this.eofComments.length > 0 &&
          (n.length > 0 &&
            (n += `

`),
          (n += this.eofComments.map((i) => i.text).join(`
`))),
        n.trimEnd() +
          `
`
      );
    }
    formatTopLevelDeclaration(e) {
      switch (e.kind) {
        case "ExportDeclaration":
          return `export ${this.formatDeclaration(e.declaration)}`;
        case "ExportDefaultDeclaration":
          return `export default ${this.formatExpression(e.expression, 0)}`;
        case "ImportDeclaration":
          return this.formatImportDeclaration(e);
        case "ExportFromDeclaration": {
          let n = e.source.parts[0],
            i = n && n.kind === "StringRawPart" ? n.value : "";
          return pt(e, `"${this.escapeStringPart(i)}"`).slice(0, -1);
        }
        case "SchemaDeclaration":
          return this.formatSchemaDeclaration(e, 0);
        case "ErrorDeclaration":
          return this.formatErrorDeclaration(e);
        case "ServiceDeclaration":
          return this.formatServiceDeclaration(e, 0);
        case "BindingDeclaration":
          return this.formatBindingDeclaration(e, 0);
        case "WhenStatement":
          return this.formatStatement(e, 0);
        case "TsEscapeDeclaration":
          return this.formatTsEscape(e.code);
        case "AsDeclaration": {
          let n = e.serviceName ? `as ${e.serviceName.name}` : "as";
          return e.code.includes(`
`)
            ? `${n} {
${e.code}
}`
            : `${n} { ${e.code} }`;
        }
      }
    }
    formatDeclaration(e) {
      switch (e.kind) {
        case "SchemaDeclaration":
          return this.formatSchemaDeclaration(e, 0);
        case "ErrorDeclaration":
          return this.formatErrorDeclaration(e);
        case "ServiceDeclaration":
          return this.formatServiceDeclaration(e, 0);
        case "BindingDeclaration":
          return this.formatBindingDeclaration(e, 0);
        case "WhenStatement":
          return this.formatStatement(e, 0);
      }
    }
    formatImportDeclaration(e) {
      let n = this.source.slice(e.span.start.offset, e.span.end.offset),
        i = e.source.parts[0],
        r = i && i.kind === "StringRawPart" ? i.value : "",
        s = `"${this.escapeStringPart(r)}"`,
        o = ot(e, s).slice(0, -1),
        a = Pt(n);
      if (a.length === 0) return o;
      let c = o.indexOf("{"),
        p = o.indexOf("}", c);
      if (c < 0 || p < 0) return n;
      let u = [o.slice(0, c + 1)],
        d = this.spaces(this.indentSize),
        l = 0,
        m = (h) => ({
          line: h.line + e.span.start.line - 1,
          column: h.line === 1 ? h.col + e.span.start.column - 1 : h.col,
        }),
        f = (h, g, E) => {
          let k = m(h);
          return k.line < g || (k.line === g && k.column < E);
        };
      for (let h of e.specifiers) {
        for (
          ;
          l < a.length && f(a[l], h.span.start.line, h.span.start.column);
        ) {
          let S = a[l++];
          S.isTrailing && m(S).line === e.span.start.line
            ? (u[0] += `  ${S.text}`)
            : u.push(`${d}${S.text}`);
        }
        let g = h.imported.name,
          E = h.local.name === g ? "" : ` as ${h.local.name}`,
          k = `${d}${h.isTypeOnly ? "type " : ""}${g}${E},`;
        (l < a.length &&
          a[l].isTrailing &&
          m(a[l]).line === h.span.end.line &&
          (k += `  ${a[l++].text}`),
          u.push(k));
      }
      for (; l < a.length;) u.push(`${d}${a[l++].text}`);
      return (
        u.push(o.slice(p)),
        u.join(`
`)
      );
    }
    formatTypeParameters(e) {
      return !e || e.length === 0
        ? ""
        : `<${e.map((n) => (n.constraint ? `${n.name.name} extends ${this.formatType(n.constraint)}` : n.name.name)).join(", ")}>`;
    }
    formatSchemaDeclaration(e, n = 0) {
      let i = e.isTs ? "ts schema " : "schema ",
        r = this.formatTypeParameters(e.typeParams),
        s = this.formatSchemaBody(e.body, n),
        o = s.startsWith(`
`)
          ? " ="
          : " = ";
      return `${i}${e.id.name}${r}${o}${s}`;
    }
    formatSchemaBody(e, n = 0) {
      switch (e.kind) {
        case "RecordSchema":
          return this.formatRecordSchema(e, n);
        case "TaggedUnionSchema":
          return this.formatTaggedUnionSchema(e, n);
        case "StructuralUnionSchema":
          return (
            `
` +
            e.members.map(
              (i) =>
                `${this.spaces(n + this.indentSize)}| ${this.formatType(i, n + this.indentSize)}`,
            ).join(`
`)
          );
        case "RefinementSchema":
          return `${this.formatType(e.baseType)} |> ${this.formatExpression(e.refinement, n)}`;
        case "TypeSignatureSchema":
          return this.formatType(e.signature);
        case "TsDerivedSchema":
          return this.formatType(e.targetType, n);
        case "ImportedTsSchema":
          return `from ts<${e.typeArguments.map((i) => this.formatType(i, n)).join(", ")}>`;
      }
    }
    formatRecordSchema(e, n = 0) {
      if (e.fields.length === 0) return "{}";
      let i = this.spaces(n + this.indentSize),
        r = this.spaces(n);
      return `{
${e.fields.map((o) => {
  let a = this.formatLeadingComments(o, i),
    c = this.getTrailingComment(o.span.end.line),
    p = o.refinement
      ? ` |> ${this.formatExpression(o.refinement, n + this.indentSize)}`
      : "",
    u = o.defaultValue
      ? ` = ${this.formatExpression(o.defaultValue, n + this.indentSize)}`
      : "";
  return `${a}${i}${o.name.name}: ${this.formatType(o.typeAnnotation, n + this.indentSize)}${p}${u}${c}`;
}).join(`
`)}
${r}}`;
    }
    formatTaggedUnionSchema(e, n = 0) {
      let i = this.spaces(n + this.indentSize);
      return `
${e.variants.map((s) => {
  let o = this.formatLeadingComments(s, i),
    a = this.getTrailingComment(s.span.end.line),
    c =
      s.fields.length > 0
        ? `(${s.fields.map((p) => `${p.name.name}: ${this.formatType(p.typeAnnotation)}`).join(", ")})`
        : "";
  return `${o}${i}| ${s.name.name}${c}${a}`;
}).join(`
`)}`;
    }
    formatErrorDeclaration(e) {
      let n = this.formatTypeParameters(e.typeParams);
      if (e.fields.length === 0) return `error ${e.id.name}${n} = {}`;
      let i = this.spaces(this.indentSize),
        r = e.fields.map((s) => {
          let o = this.formatLeadingComments(s, i),
            a = this.getTrailingComment(s.span.end.line);
          return `${o}${i}${s.name.name}: ${this.formatType(s.typeAnnotation)}${a}`;
        }).join(`
`);
      return `error ${e.id.name}${n} = {
${r}
}`;
    }
    formatServiceDeclaration(e, n = 0) {
      let i = "";
      if (e.customTag) {
        let a = e.customTag.parts[0],
          c = a && a.kind === "StringRawPart" ? a.value : "";
        i = ` "${this.escapeStringPart(c)}"`;
      }
      let r = this.formatTypeParameters(e.typeParams),
        s = this.spaces(n + this.indentSize),
        o = e.members.map((a) => {
          let c = this.formatLeadingComments(a, s),
            p = this.getTrailingComment(a.span.end.line);
          return `${c}${s}${a.name.name}: ${this.formatType(a.typeAnnotation)}${p}`;
        }).join(`
`);
      return e.members.length === 0
        ? `service ${e.id.name}${r}${i} = {}`
        : `service ${e.id.name}${r}${i} = {
${o}
${this.spaces(n)}}`;
    }
    formatBindingDeclaration(e, n = 0) {
      let i = e.isJs ? "js " : "",
        r = e.isMut ? "mut " : "",
        s = e.typeAnnotation ? `: ${this.formatType(e.typeAnnotation)}` : "",
        o =
          e.id.kind === "Identifier" || e.id.kind === "UpperIdentifier"
            ? e.id.name
            : this.formatPattern(e.id),
        a = `${i}${r}${o}${s} =`,
        c = this.formatBindingInit(e, n);
      return `${a}${c}`;
    }
    formatBindingTarget(e) {
      return e.kind === "Identifier" || e.kind === "UpperIdentifier"
        ? e.name
        : this.formatPattern(e);
    }
    formatBindingInit(e, n = 0) {
      let i = e.init;
      if (i.kind === "FunctionExpression") {
        let s = this.formatTypeParameters(i.typeParams),
          o = i.params
            .map((l) => {
              let m = l.isRest ? "..." : "",
                f = l.typeAnnotation
                  ? `: ${this.formatType(l.typeAnnotation)}`
                  : "",
                h = l.defaultValue
                  ? ` = ${this.formatExpression(l.defaultValue, n)}`
                  : "";
              return `${m}${this.formatBindingTarget(l.name)}${f}${h}`;
            })
            .join(", "),
          a = i.returnType ? `: ${this.formatType(i.returnType)}` : "",
          p =
            i.params.length === 0 &&
            !i.returnType &&
            i.span &&
            this.source.slice(i.span.start.offset, i.span.start.offset + 2) ===
              "=>"
              ? " =>"
              : ` ${s}(${o})${a} =>`;
        if (i.body.kind === "BlockStatement") {
          let l = this.formatBlockStatement(i.body, n + this.indentSize);
          return `${p}
${l}`;
        }
        let u = this.tryFormatExpandedPipeline(i.body, n);
        if (u !== null)
          return `${p}
${this.spaces(n + this.indentSize)}${u}`;
        let d = this.formatExpression(i.body, n);
        return `${p} ${d}`;
      }
      if (i.kind === "RecordExpression" && this.shouldExpandRecord(i, n))
        return ` ${this.formatRecordExpression(i, n)}`;
      let r = this.tryFormatExpandedPipeline(i, n);
      if (r !== null)
        return `
${this.spaces(n + this.indentSize)}${r}`;
      if (i.kind === "EffectBlockExpression")
        return `
${this.spaces(n + this.indentSize)}${this.formatEffectBlock(i, n + this.indentSize)}`;
      if (
        i.kind === "MatchExpression" &&
        !(
          i.arms.length > 0 &&
          i.arms[0].span.start.line === i.span.start.line &&
          i.arms.every((o) => o.body.kind !== "BlockStatement")
        )
      )
        return `
${this.spaces(n + this.indentSize)}${this.formatMatchExpression(i, n + this.indentSize)}`;
      if (i.span.start.line > e.span.start.line)
        return `
${this.spaces(n + this.indentSize)}${this.formatExpression(i, n + this.indentSize)}`;
      if (
        i.kind === "BinaryExpression" &&
        (i.operator === "and" || i.operator === "or")
      ) {
        let s = this.formatExpression(i, n + this.indentSize);
        return s.includes(`
`)
          ? `
${this.spaces(n + this.indentSize)}${s}`
          : ` ${s}`;
      }
      return ` ${this.formatExpression(i, n)}`;
    }
    unrollPipeline(e) {
      let n = [],
        i = e;
      for (; i.kind === "PipelineExpression";)
        (n.unshift({ deferred: i.deferred ?? !1, expr: i.right }),
          (i = i.left));
      return { head: i, steps: n };
    }
    shouldExpandPipeline(e, n) {
      let i = e.steps[e.steps.length - 1].expr;
      if (
        this.inlinePipelineDepth > 0 &&
        e.head.span.start.line === i.span.end.line
      )
        return !1;
      if (e.steps.length > 1) return !0;
      let r = e.steps[0].expr;
      if (
        e.head.span.end.line < r.span.start.line ||
        e.head.kind === "EffectBlockExpression"
      )
        return !0;
      let s = `${this.formatExpression(e.head, n)} |> ${this.formatExpression(r, n)}`,
        o = Math.min(80, this.lineWidth);
      return (
        s.includes(`
`) || n + s.length > o
      );
    }
    tryFormatExpandedPipeline(e, n) {
      if (e.kind !== "PipelineExpression") return null;
      let i = n + this.indentSize;
      return this.shouldExpandPipeline(this.unrollPipeline(e), i)
        ? this.formatPipelineExpression(e, i)
        : null;
    }
    formatPrefixedRhs(e, n, i) {
      let r = this.tryFormatExpandedPipeline(n, i);
      return r !== null
        ? `${e}
${this.spaces(i + this.indentSize)}${r}`
        : `${e} ${this.formatExpression(n, i)}`;
    }
    formatPipelineExpression(e, n = 0) {
      let i = this.unrollPipeline(e),
        r = this.shouldExpandPipeline(i, n),
        s = this.formatExpression(i.head, n);
      if (!r) {
        let c = i.steps
          .map(
            (p) =>
              `${p.deferred ? "|>>" : "|>"} ${this.formatExpression(p.expr, n)}`,
          )
          .join(" ");
        return `${s} ${c}`;
      }
      let o = this.spaces(n),
        a = i.steps.map((c) => {
          let p = c.deferred ? "|>>" : "|>",
            u = this.getTrailingComment(c.expr.span.end.line);
          return `${o}${p} ${this.formatExpression(c.expr, n)}${u}`;
        }).join(`
`);
      return `${s}
${a}`;
    }
    formatTarget(e) {
      return e.kind === "Identifier"
        ? e.name
        : e.kind === "IndexExpression"
          ? this.formatExpression(e, 0)
          : e.path.map((n) => n.name).join(".");
    }
    formatStatement(e, n) {
      switch (e.kind) {
        case "BindingDeclaration":
          return this.formatBindingDeclaration(e, n);
        case "AssignmentStatement":
          return this.formatPrefixedRhs(
            `${this.formatTarget(e.target)} =`,
            e.value,
            n,
          );
        case "ExpressionStatement":
          return (
            this.tryFormatExpandedPipeline(e.expression, n) ??
            this.formatExpression(e.expression, n)
          );
        case "ReturnStatement":
          return this.formatPrefixedRhs("=>", e.argument, n);
        case "WhenStatement":
          return e.isEarlyReturn
            ? this.formatPrefixedRhs(
                `when (${this.formatExpression(e.condition, n)}) =>`,
                e.consequent,
                n,
              )
            : `when (${this.formatExpression(e.condition, n)}) {
${this.formatBlockStatement(e.consequent, n + this.indentSize, !0)}
${this.spaces(n)}}`;
      }
    }
    formatCommentedList(e, n, i) {
      let r = [];
      for (let s = 0; s < e.length; s++) {
        let o = e[s],
          a = "span" in o ? o.span : void 0,
          c = this.formatLeadingComments(o, n),
          p = a ? this.getTrailingComment(a.end.line) : "";
        if ((r.push(`${c}${n}${i(o, s)}${p}`), s < e.length - 1)) {
          let u = e[s + 1],
            d = "span" in u ? u.span : void 0;
          d && a && d.start.line - a.end.line > 1 && r.push("");
        }
      }
      return r;
    }
    formatBlockStatement(e, n, i = !1) {
      let r = [],
        s = this.spaces(n),
        o = this.formatLeadingComments(e, s);
      o && r.push(o.trimEnd());
      let a =
          !i &&
          e.statements.length === 1 &&
          e.statements[0].kind === "ReturnStatement" &&
          !e.finalExpression,
        c = e.finalExpression
          ? [...e.statements, e.finalExpression]
          : e.statements;
      return (
        r.push(
          ...this.formatCommentedList(c, s, (p, u) => {
            if (u >= e.statements.length)
              return this.formatExpression(e.finalExpression, n);
            let d = e.statements[u];
            return a && d.kind === "ReturnStatement"
              ? this.formatExpression(d.argument, n)
              : this.formatStatement(d, n);
          }),
        ),
        r.join(`
`)
      );
    }
    formatEffectBlock(e, n = 0) {
      let i = n + this.indentSize,
        r = this.spaces(i),
        s = [...e.body, e.finalExpression],
        o = this.formatCommentedList(s, r, (c, p) =>
          p < e.body.length
            ? this.formatEffectStatement(e.body[p], i)
            : `=> ${this.formatExpression(e.finalExpression, i)}`,
        );
      return `${e.unscoped ? "effect (unscoped)" : "effect"} {
${o.join(`
`)}
${this.spaces(n)}}`;
    }
    formatParBlock(e, n = 0) {
      let i = n + this.indentSize,
        r = this.spaces(i),
        s = e.hasExplicitReturn ? [...e.body, e.finalExpression] : e.body,
        o = this.formatCommentedList(s, r, (c, p) =>
          p < e.body.length
            ? this.formatEffectStatement(e.body[p], i)
            : `=> ${this.formatExpression(e.finalExpression, i)}`,
        );
      return `par${e.concurrency ? ` (${this.formatExpression(e.concurrency)})` : ""} {
${o.join(`
`)}
${this.spaces(n)}}`;
    }
    formatEffectStatement(e, n) {
      switch (e.kind) {
        case "EffectBindStatement":
          return `${e.id.kind === "Identifier" ? e.id.name : this.formatPattern(e.id)} <- ${this.formatExpression(e.effect, n)}`;
        case "EffectDiscardStatement":
          return `_ <- ${this.formatExpression(e.effect, n)}`;
        case "BindingDeclaration":
          return this.formatBindingDeclaration(e, n);
        case "AssignmentStatement":
          return `${this.formatTarget(e.target)} = ${this.formatExpression(e.value, n)}`;
        case "EffectControlFlowStatement":
          return this.formatExpression(e.statement, n);
        case "WhenStatement":
          return this.formatStatement(e, n);
      }
    }
    formatMatchExpression(e, n = 0) {
      let i = e.isCatch ? "catch" : "match";
      if (
        e.arms.length > 0 &&
        e.arms[0].span.start.line === e.span.start.line &&
        e.arms.every((a) => a.body.kind !== "BlockStatement")
      ) {
        let a = e.scrutinee ? ` ${this.formatExpression(e.scrutinee, n)}` : "",
          c = e.arms.map((p) => this.formatMatchArmInline(p)).join(" ");
        return `${i}${a} ${c}`;
      }
      let s = e.scrutinee ? ` ${this.formatExpression(e.scrutinee, n)}` : "",
        o = e.arms.map((a) => this.formatMatchArm(a, n + this.indentSize))
          .join(`
`);
      return `${i}${s}
${o}`;
    }
    formatMatchArm(e, n) {
      let i = this.spaces(n),
        r = this.formatLeadingComments(e, i),
        s = this.getTrailingComment(e.span.end.line),
        o = this.formatPattern(e.pattern),
        a = e.guard
          ? ` when ${this.formatExpression(e.guard, n + this.indentSize)}`
          : "";
      if (e.body.kind === "BlockStatement") {
        let c = n + this.indentSize * 2,
          p = this.formatBlockStatement(e.body, c);
        return `${r}${i}| ${o}${a} =>
${p}${s}`;
      } else {
        if (e.body.kind === "PipelineExpression") {
          let p = n + this.indentSize,
            u = this.formatExpression(e.body, p);
          if (
            u.includes(`
`)
          )
            return `${r}${i}| ${o}${a} =>
${this.spaces(p)}${u}${s}`;
        }
        let c = this.formatExpression(e.body, n);
        return `${r}${i}| ${o}${a} => ${c}${s}`;
      }
    }
    formatMatchArmInline(e) {
      let n = this.formatPattern(e.pattern),
        i = e.guard ? ` when ${this.formatExpression(e.guard, 0)}` : "",
        r =
          e.body.kind === "BlockStatement"
            ? this.formatBlockStatement(e.body, 0)
            : this.formatExpression(e.body, 0);
      return `| ${n}${i} => ${r}`;
    }
    formatPattern(e) {
      switch (e.kind) {
        case "WildcardPattern":
          return "_";
        case "LiteralPattern":
          return e.literal.kind === "BooleanLiteral" && e.literal.rawExpr
            ? this.formatExpression(e.literal.rawExpr, 0)
            : this.formatLiteral(e.literal);
        case "VariablePattern":
          return e.name.name;
        case "ConstructorPattern": {
          let n =
            e.args.length > 0
              ? `(${e.args.map((i) => this.formatPattern(i)).join(", ")})`
              : "";
          return `${e.constructorName.name}${n}`;
        }
        case "RecordPattern":
          return `{ ${e.fields.map((n) => (n.isRest ? `...${n.key.name}` : n.pattern ? `${n.key.name}: ${this.formatPattern(n.pattern)}` : n.key.name)).join(", ")} }`;
        case "ArrayPattern":
          return `[${e.elements.map((n) => this.formatPattern(n)).join(", ")}]`;
        case "RestPattern":
          return `...${this.formatPattern(e.argument)}`;
        case "OrPattern":
          return e.patterns.map((n) => this.formatPattern(n)).join(" | ");
      }
    }
    shouldExpandRecord(e, n = 0) {
      if (e.entries.length === 0) return !1;
      if (
        e.entries.length >= 3 ||
        e.entries[0].span.start.line > e.span.start.line ||
        e.entries.some((o) => o.span.end.line > o.span.start.line)
      )
        return !0;
      let i = e.entries.some((o) => o.kind === "SpreadEntry"),
        r = e.entries.map((o) => this.formatRecordEntry(o, n)).join(", ");
      if (
        r.includes(`
`) ||
        (i && e.entries.length >= 2 && n + r.length + 4 > 50)
      )
        return !0;
      let s = Math.min(60, this.lineWidth);
      return n + r.length + 4 > s;
    }
    formatRecordExpression(e, n = 0) {
      if (e.entries.length === 0) return "{}";
      if (!this.shouldExpandRecord(e, n))
        return `{ ${e.entries.map((a) => this.formatRecordEntry(a, n)).join(", ")} }`;
      let i = this.spaces(n + this.indentSize),
        r = this.spaces(n);
      return `{
${this.formatCommentedList(e.entries, i, (o) =>
  this.formatRecordEntry(o, n + this.indentSize),
).join(`
`)}
${r}}`;
    }
    formatRecordEntry(e, n = 0) {
      switch (e.kind) {
        case "SpreadEntry":
          return `...${this.formatExpression(e.argument, n)}`;
        case "FieldEntry":
          return `${vn.has(e.key.name) ? `"${e.key.name}"` : e.key.name}: ${this.formatExpression(e.value, n)}`;
        case "DotPathEntry":
          return `${e.path.map((i) => i.name).join(".")}: ${this.formatExpression(e.value, n)}`;
        case "ShorthandEntry":
          return e.key.name;
      }
    }
    formatArrayExpression(e, n = 0) {
      if (e.elements.length === 0) return "[]";
      let i =
          e.elements.some((c) => c.span.end.line > c.span.start.line) ||
          (e.elements.length > 0 &&
            e.elements[0].span.start.line > e.span.start.line),
        r = e.elements.map((c) => this.formatExpression(c, n)).join(", ");
      if (
        !i &&
        n + r.length + 2 <= this.lineWidth &&
        !r.includes(`
`)
      )
        return `[${r}]`;
      let s = this.spaces(n + this.indentSize),
        o = this.spaces(n);
      return `[
${e.elements.map((c) => `${s}${this.formatExpression(c, n + this.indentSize)}`)
  .join(`,
`)}
${o}]`;
    }
    formatBinaryExpression(e, n = 0, i, r) {
      let s = In[e.operator] ?? 0,
        o = i ? (In[i] ?? 0) : 0,
        a = !1;
      if (i) {
        if (s < o) a = !0;
        else if (s === o) {
          let m = ar[i] ?? "left";
          ((m === "left" && r) || (m === "right" && !r)) && (a = !0);
        }
      }
      let c = this.formatBinaryOperand(e.left, n, e.operator, !1),
        p = this.formatBinaryOperand(e.right, n, e.operator, !0),
        u = `${c} ${e.operator} ${p}`,
        d = e.operator === "and" || e.operator === "or",
        l = e.left.span.end.line < e.right.span.start.line;
      if (d && l) {
        let m = `${c}
${this.spaces(n)}${e.operator} ${p}`;
        return a ? `(${m})` : m;
      }
      return a ? `(${u})` : u;
    }
    formatBinaryOperand(e, n, i, r) {
      return e.kind === "BinaryExpression"
        ? this.formatBinaryExpression(e, n, i, r)
        : e.kind === "PipelineExpression"
          ? `(${this.formatPipelineExpression(e, n)})`
          : this.formatExpression(e, n);
    }
    formatUnaryExpression(e, n = 0) {
      let i = e.operator === "not" ? "not " : "-",
        r;
      return (
        e.argument.kind === "BinaryExpression" ||
        e.argument.kind === "PipelineExpression"
          ? (r = `(${this.formatExpression(e.argument, n)})`)
          : (r = this.formatExpression(e.argument, n)),
        `${i}${r}`
      );
    }
    formatCallExpression(e, n = 0) {
      let i;
      if (
        (e.callee.kind === "FunctionExpression"
          ? (i = `(${this.formatExpression(e.callee, n)})`)
          : (i = this.formatExpression(e.callee, n)),
        e.args.length === 0)
      )
        return `${i}()`;
      let r = e.args[e.args.length - 1];
      if (
        r.kind === "FunctionExpression" &&
        (r.body.kind === "BlockStatement" ||
          r.body.kind === "MatchExpression" ||
          r.body.kind === "EffectBlockExpression" ||
          r.body.kind === "ParBlockExpression" ||
          (r.body.kind === "PipelineExpression" &&
            this.tryFormatExpandedPipeline(r.body, n) !== null))
      ) {
        let a = this.formatExpression(r, n),
          c =
            a.split(`
`)[0] ?? "",
          p =
            a.endsWith("}") && c.includes("{")
              ? ")"
              : `
${this.spaces(n)})`;
        if (e.args.length === 1) return `${i}(${a}${p}`;
        let u = e.args
          .slice(0, -1)
          .map((d) => this.formatExpression(d, n))
          .join(", ");
        return `${i}(${u}, ${a}${p}`;
      }
      let o = e.args.map((a) => this.formatExpression(a, n)).join(", ");
      return `${i}(${o})`;
    }
    formatExpression(e, n = 0) {
      switch (e.kind) {
        case "PipelineExpression":
          return this.formatPipelineExpression(e, n);
        case "BinaryExpression":
          return this.formatBinaryExpression(e, n);
        case "UnaryExpression":
          return this.formatUnaryExpression(e, n);
        case "CallExpression":
          return this.formatCallExpression(e, n);
        case "ServiceLayerExpression": {
          let i = this.formatExpression(e.service, n);
          if (e.implementation.kind === "RecordExpression")
            return `${i} ${this.formatRecordExpression(e.implementation, n)}`;
          let r = n + this.indentSize,
            s = this.formatCommentedList(
              [e.implementation],
              this.spaces(r),
              (o) => this.formatEffectBlock({ ...o, unscoped: !1 }, r),
            );
          return `${i} {
${s.join(`
`)}
${this.spaces(n)}}`;
        }
        case "MemberExpression":
          return `${this.formatExpression(e.object, n)}.${e.property.name}`;
        case "IndexExpression":
          return `${this.formatExpression(e.object, n)}[${this.formatExpression(e.index, n)}]`;
        case "RecordExpression":
          return this.formatRecordExpression(e, n);
        case "ArrayExpression":
          return this.formatArrayExpression(e, n);
        case "FunctionExpression":
          return this.formatFunctionExpression(e, n);
        case "MutBlockExpression":
          return `mut (${e.draftParam.name}) =>
${this.formatFunctionBody(e.body, n + this.indentSize)}`;
        case "MatchExpression":
          return this.formatMatchExpression(e, n);
        case "EffectBlockExpression":
          return this.formatEffectBlock(e, n);
        case "ParBlockExpression":
          return this.formatParBlock(e, n);
        case "TypedHole":
          return e.label ? `??? "${this.escapeStringPart(e.label)}"` : "???";
        case "Placeholder":
          return "_";
        case "NumberLiteral":
          return e.raw ?? e.value.toString();
        case "BooleanLiteral":
          return e.value ? "true" : "false";
        case "StringLiteral":
          return this.formatStringLiteral(e);
        case "TemplateLiteral":
          return this.formatTemplateLiteral(e);
        case "TaggedTemplateExpression":
          return this.formatTaggedTemplateExpression(e, n);
        case "Identifier":
        case "UpperIdentifier":
          return e.name;
        case "JSXElement":
          return this.jsxFormatter.formatJsxElement(e, n);
        case "JSXSelfClosingElement":
          return this.jsxFormatter.formatJsxSelfClosingElement(e, n);
        case "JsExpression":
          return `js ${this.formatExpression(e.expression, n)}`;
        case "TsEscapeExpression":
          return this.formatTsEscape(e.code);
        case "SpreadElement":
          return `...${this.formatExpression(e.argument, n)}`;
      }
    }
    formatFunctionBody(e, n) {
      return e.kind === "BlockStatement"
        ? this.formatBlockStatement(e, n)
        : `${this.spaces(n)}${this.formatExpression(e, n)}`;
    }
    formatStringLiteral(e) {
      let n = '"';
      for (let i of e.parts)
        i.kind === "StringRawPart"
          ? (n += this.escapeStringPart(i.value))
          : (n += `{${this.formatExpression(i.expression, 0)}}`);
      return ((n += '"'), n);
    }
    formatTemplateLiteral(e) {
      let n = "`";
      for (let i of e.parts)
        i.kind === "StringRawPart"
          ? (n += i.value)
          : (n += `\${${this.formatExpression(i.expression, 0)}}`);
      return ((n += "`"), n);
    }
    formatTaggedTemplateExpression(e, n) {
      let i = this.formatExpression(e.tag, n),
        r = "";
      return (
        e.typeArguments &&
          e.typeArguments.length > 0 &&
          (r =
            "<" +
            e.typeArguments.map((s) => this.formatType(s)).join(", ") +
            ">"),
        `${i}${r}${this.formatTemplateLiteral(e.template)}`
      );
    }
    formatLiteral(e) {
      switch (e.kind) {
        case "NumberLiteral":
          return e.raw ?? e.value.toString();
        case "BooleanLiteral":
          return e.value ? "true" : "false";
        case "StringLiteral":
          return this.formatStringLiteral(e);
      }
    }
    formatFunctionExpression(e, n = 0) {
      let i = this.formatTypeParameters(e.typeParams),
        r = e.params
          .map((c) => {
            let p = c.isRest ? "..." : "",
              u = c.typeAnnotation
                ? `: ${this.formatType(c.typeAnnotation)}`
                : "",
              d = c.defaultValue
                ? ` = ${this.formatExpression(c.defaultValue, n)}`
                : "";
            return `${p}${this.formatBindingTarget(c.name)}${u}${d}`;
          })
          .join(", "),
        s = e.returnType ? `: ${this.formatType(e.returnType)}` : "",
        a =
          e.params.length === 0 &&
          !e.returnType &&
          e.span &&
          this.source.slice(e.span.start.offset, e.span.start.offset + 2) ===
            "=>"
            ? "=>"
            : `${i}(${r})${s} =>`;
      if (e.body.kind === "BlockStatement") {
        if (e.body.statements.length === 1 && !e.body.finalExpression) {
          let p = e.body.statements[0],
            u =
              p?.kind === "ReturnStatement"
                ? p.argument
                : p?.kind === "ExpressionStatement"
                  ? p.expression
                  : null;
          if (u) return this.formatPrefixedRhs(a, u, n);
        } else if (e.body.statements.length === 0 && e.body.finalExpression) {
          let p = this.tryFormatExpandedPipeline(e.body.finalExpression, n);
          if (p !== null)
            return `${a}
${this.spaces(n + this.indentSize)}${p}`;
          if (!(
            this.source.length === 0 ||
            this.source[e.body.span?.start.offset ?? -1] === "{"
          )) {
            let d = this.formatBlockStatement(e.body, n + this.indentSize);
            return `${a}
${d}`;
          }
        }
        let c = this.formatBlockStatement(e.body, n + this.indentSize);
        return this.source.length === 0
          ? c
            ? `${a} {
${c}
${this.spaces(n)}}`
            : `${a} {}`
          : `${a}
${c}`;
      } else return this.formatPrefixedRhs(a, e.body, n);
    }
    formatType(e, n = 0) {
      switch (e.kind) {
        case "QualifiedTypeReferenceNode": {
          let i = e.typeArgs?.length
            ? `<${e.typeArgs.map((r) => this.formatType(r, n)).join(", ")}>`
            : "";
          return `${e.parts.map((r) => r.name).join(".")}${i}`;
        }
        case "TypeReferenceNode": {
          let i =
            e.typeArgs && e.typeArgs.length > 0
              ? `<${e.typeArgs.map((r) => this.formatType(r, n)).join(", ")}>`
              : "";
          return `${e.name.name[0].toUpperCase()}${e.name.name.slice(1)}${i}`;
        }
        case "FunctionTypeNode": {
          let i = e.params
            .map((r) => {
              let s = r.isRest ? "..." : "",
                o = r.typeAnnotation
                  ? this.formatType(r.typeAnnotation, n)
                  : "Unknown";
              return r.name
                ? `${s}${this.formatBindingTarget(r.name)}: ${o}`
                : `${s}${o}`;
            })
            .join(", ");
          return `${this.formatTypeParameters(e.typeParams)}(${i}) => ${this.formatType(e.returnType, n)}`;
        }
        case "EffectTypeNode": {
          let i = [this.formatType(e.success, n)];
          return (
            e.error &&
              (i.push(this.formatType(e.error, n)),
              e.requirements && i.push(this.formatType(e.requirements, n))),
            `Effect<${i.join(", ")}>`
          );
        }
        case "RecordTypeNode": {
          if (e.fields.length === 0) return "{}";
          let i = e.fields.length >= 3 || e.span.start.line !== e.span.end.line,
            r = e.fields
              .map(
                (p) =>
                  `${vn.has(p.name.name) ? `"${p.name.name}"` : p.name.name}: ${this.formatType(p.typeAnnotation, n)}${p.defaultValue ? ` = ${this.formatExpression(p.defaultValue, n)}` : ""}`,
              )
              .join(", "),
            s = Math.min(60, this.lineWidth);
          if (
            !i &&
            n + r.length + 4 <= s &&
            !r.includes(`
`)
          )
            return `{ ${r} }`;
          let o = this.spaces(n + this.indentSize),
            a = this.spaces(n);
          return `{
${e.fields.map((p) => {
  let u = vn.has(p.name.name) ? `"${p.name.name}"` : p.name.name;
  return `${o}${u}: ${this.formatType(p.typeAnnotation, n + this.indentSize)}${p.defaultValue ? ` = ${this.formatExpression(p.defaultValue, n + this.indentSize)}` : ""}`;
}).join(`
`)}
${a}}`;
        }
        case "ArrayTypeNode":
          return `Array<${this.formatType(e.elementType, n)}>`;
        case "UnionTypeNode":
          return e.types.map((i) => this.formatType(i, n)).join(" | ");
        case "IntersectionTypeNode":
          return e.types.map((i) => this.formatType(i, n)).join(" & ");
        case "LiteralTypeNode":
          return JSON.stringify(e.value);
        case "TypeQueryNode":
          return `typeof ${this.formatExpression(e.expr, n)}`;
        case "IndexedAccessTypeNode":
          return `${this.formatType(e.objectType, n)}[${this.formatType(e.indexType, n)}]`;
        case "ParenthesizedTypeNode":
          return `(${this.formatType(e.typeNode, n)})`;
        case "TsEscapeTypeNode":
          return this.formatTsEscape(e.code);
      }
    }
    formatTsEscape(e) {
      return e.includes(`
`)
        ? `ts {
${e}
}`
        : `ts { ${e} }`;
    }
  };
function cr(t, e) {
  let n = e?.filename ?? "<anonymous>",
    i = t;
  try {
    i = rr(t, n, "bare").text;
  } catch {}
  let s = new Ne(i, n).tokenize(),
    a = new Pe(s, n).parse();
  return new Cn(i, a, e).format();
}
var Zo = "0.2.23";
function dr(t, e, n) {
  if (t instanceof L)
    return {
      phase: "lex",
      message: t.rawMessage ?? t.message,
      line: t.span?.start.line,
      column: t.span?.start.column,
      formatted: t.format(e, { highlightCode: !1 }),
    };
  if (t instanceof b)
    return {
      phase: "parse",
      message: t.rawMessage ?? t.message,
      line: t.span?.start.line,
      column: t.span?.start.column,
      formatted: t.format(e, { highlightCode: !1 }),
    };
  if (t instanceof N)
    return {
      phase: n,
      message: t.rawMessage ?? t.message,
      line: t.span?.start.line,
      column: t.span?.start.column,
      formatted: t.format(e, { highlightCode: !1 }),
    };
  let i = t instanceof Error ? t.message : String(t);
  return { phase: n, message: i, formatted: i };
}
function ep(t, e = {}) {
  let n = e.filename ?? (e.jsx ? "playground.funx" : "playground.fun"),
    i = "lex";
  try {
    let s = new Ne(t, n).tokenize();
    i = "parse";
    let a = new Pe(s, n, t).parse();
    i = "emit";
    let p = new bt(a, void 0, {
        modularEffectImports: e.modularEffectImports ?? !1,
      }).emit(),
      u = n.endsWith(".funx") ? ".tsx" : ".ts";
    return { ok: !0, typescript: p, targetExtension: u };
  } catch (r) {
    return { ok: !1, error: dr(r, t, i) };
  }
}
function tp(t, e = {}) {
  let n = e.filename ?? (e.jsx ? "playground.funx" : "playground.fun");
  try {
    return { ok: !0, formatted: cr(t, { filename: n }) };
  } catch (i) {
    return { ok: !1, error: dr(i, t, "parse") };
  }
}
export {
  Zo as FUNKSCRIPT_VERSION,
  ep as compileFunkScript,
  tp as formatFunkScript,
};
