var Tr = Object.create;
var Mn = Object.defineProperty;
var Sr = Object.getOwnPropertyDescriptor;
var $r = Object.getOwnPropertyNames;
var br = Object.getPrototypeOf,
  Nr = Object.prototype.hasOwnProperty;
var we = (t, e) => () => {
  try {
    return (e || t((e = { exports: {} }).exports, e), e.exports);
  } catch (n) {
    throw ((e = 0), n);
  }
};
var Rr = (t, e, n, i) => {
  if ((e && typeof e == "object") || typeof e == "function")
    for (let r of $r(e))
      !Nr.call(t, r) &&
        r !== n &&
        Mn(t, r, {
          get: () => e[r],
          enumerable: !(i = Sr(e, r)) || i.enumerable,
        });
  return t;
};
var Ar = (t, e, n) => (
  (n = t != null ? Tr(br(t)) : {}),
  Rr(
    e || !t || !t.__esModule
      ? Mn(n, "default", { value: t, enumerable: !0 })
      : n,
    t,
  )
);
var Un = we((Es, Dt) => {
  var B = String,
    _n = function () {
      return {
        isColorSupported: !1,
        reset: B,
        bold: B,
        dim: B,
        italic: B,
        underline: B,
        inverse: B,
        hidden: B,
        strikethrough: B,
        black: B,
        red: B,
        green: B,
        yellow: B,
        blue: B,
        magenta: B,
        cyan: B,
        white: B,
        gray: B,
        bgBlack: B,
        bgRed: B,
        bgGreen: B,
        bgYellow: B,
        bgBlue: B,
        bgMagenta: B,
        bgCyan: B,
        bgWhite: B,
        blackBright: B,
        redBright: B,
        greenBright: B,
        yellowBright: B,
        blueBright: B,
        magentaBright: B,
        cyanBright: B,
        whiteBright: B,
        bgBlackBright: B,
        bgRedBright: B,
        bgGreenBright: B,
        bgYellowBright: B,
        bgBlueBright: B,
        bgMagentaBright: B,
        bgCyanBright: B,
        bgWhiteBright: B,
      };
    };
  Dt.exports = _n();
  Dt.exports.createColors = _n;
});
var jn = we((et) => {
  Object.defineProperty(et, "__esModule", { value: !0 });
  et.default =
    /((['"])(?:(?!\2|\\).|\\(?:\r\n|[\s\S]))*(\2)?|`(?:[^`\\$]|\\[\s\S]|\$(?!\{)|\$\{(?:[^{}]|\{[^}]*\}?)*\}?)*(`)?)|(\/\/.*)|(\/\*(?:[^*]|\*(?!\/))*(\*\/)?)|(\/(?!\*)(?:\[(?:(?![\]\\]).|\\.)*\]|(?![\/\]\\]).|\\.)+\/(?:(?!\s*(?:\b|[\u0080-\uFFFF$\\'"~({]|[+\-!](?!=)|\.?\d))|[gmiyus]{1,6}\b(?![\u0080-\uFFFF$\\]|\s*(?:[+\-*%&|^<>!=?({]|\/(?![\/*])))))|(0[xX][\da-fA-F]+|0[oO][0-7]+|0[bB][01]+|(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?)|((?!\d)(?:(?!\s)[$\w\u0080-\uFFFF]|\\u[\da-fA-F]{4}|\\u\{[\da-fA-F]+\})+)|(--|\+\+|&&|\|\||=>|\.{3}|(?:[+\-\/%&|^]|\*{1,2}|<{1,2}|>{1,3}|!=?|={1,2})=?|[?~.,:;[\](){}])|(\s+)|(^$|[\s\S])/g;
  et.matchToToken = function (t) {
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
var Gn = we((xe) => {
  "use strict";
  Object.defineProperty(xe, "__esModule", { value: !0 });
  xe.isIdentifierChar = Vn;
  xe.isIdentifierName = Cr;
  xe.isIdentifierStart = Wn;
  var Bt =
      "\xAA\xB5\xBA\xC0-\xD6\xD8-\xF6\xF8-\u02C1\u02C6-\u02D1\u02E0-\u02E4\u02EC\u02EE\u0370-\u0374\u0376\u0377\u037A-\u037D\u037F\u0386\u0388-\u038A\u038C\u038E-\u03A1\u03A3-\u03F5\u03F7-\u0481\u048A-\u052F\u0531-\u0556\u0559\u0560-\u0588\u05D0-\u05EA\u05EF-\u05F2\u0620-\u064A\u066E\u066F\u0671-\u06D3\u06D5\u06E5\u06E6\u06EE\u06EF\u06FA-\u06FC\u06FF\u0710\u0712-\u072F\u074D-\u07A5\u07B1\u07CA-\u07EA\u07F4\u07F5\u07FA\u0800-\u0815\u081A\u0824\u0828\u0840-\u0858\u0860-\u086A\u0870-\u0887\u0889-\u088F\u08A0-\u08C9\u0904-\u0939\u093D\u0950\u0958-\u0961\u0971-\u0980\u0985-\u098C\u098F\u0990\u0993-\u09A8\u09AA-\u09B0\u09B2\u09B6-\u09B9\u09BD\u09CE\u09DC\u09DD\u09DF-\u09E1\u09F0\u09F1\u09FC\u0A05-\u0A0A\u0A0F\u0A10\u0A13-\u0A28\u0A2A-\u0A30\u0A32\u0A33\u0A35\u0A36\u0A38\u0A39\u0A59-\u0A5C\u0A5E\u0A72-\u0A74\u0A85-\u0A8D\u0A8F-\u0A91\u0A93-\u0AA8\u0AAA-\u0AB0\u0AB2\u0AB3\u0AB5-\u0AB9\u0ABD\u0AD0\u0AE0\u0AE1\u0AF9\u0B05-\u0B0C\u0B0F\u0B10\u0B13-\u0B28\u0B2A-\u0B30\u0B32\u0B33\u0B35-\u0B39\u0B3D\u0B5C\u0B5D\u0B5F-\u0B61\u0B71\u0B83\u0B85-\u0B8A\u0B8E-\u0B90\u0B92-\u0B95\u0B99\u0B9A\u0B9C\u0B9E\u0B9F\u0BA3\u0BA4\u0BA8-\u0BAA\u0BAE-\u0BB9\u0BD0\u0C05-\u0C0C\u0C0E-\u0C10\u0C12-\u0C28\u0C2A-\u0C39\u0C3D\u0C58-\u0C5A\u0C5C\u0C5D\u0C60\u0C61\u0C80\u0C85-\u0C8C\u0C8E-\u0C90\u0C92-\u0CA8\u0CAA-\u0CB3\u0CB5-\u0CB9\u0CBD\u0CDC-\u0CDE\u0CE0\u0CE1\u0CF1\u0CF2\u0D04-\u0D0C\u0D0E-\u0D10\u0D12-\u0D3A\u0D3D\u0D4E\u0D54-\u0D56\u0D5F-\u0D61\u0D7A-\u0D7F\u0D85-\u0D96\u0D9A-\u0DB1\u0DB3-\u0DBB\u0DBD\u0DC0-\u0DC6\u0E01-\u0E30\u0E32\u0E33\u0E40-\u0E46\u0E81\u0E82\u0E84\u0E86-\u0E8A\u0E8C-\u0EA3\u0EA5\u0EA7-\u0EB0\u0EB2\u0EB3\u0EBD\u0EC0-\u0EC4\u0EC6\u0EDC-\u0EDF\u0F00\u0F40-\u0F47\u0F49-\u0F6C\u0F88-\u0F8C\u1000-\u102A\u103F\u1050-\u1055\u105A-\u105D\u1061\u1065\u1066\u106E-\u1070\u1075-\u1081\u108E\u10A0-\u10C5\u10C7\u10CD\u10D0-\u10FA\u10FC-\u1248\u124A-\u124D\u1250-\u1256\u1258\u125A-\u125D\u1260-\u1288\u128A-\u128D\u1290-\u12B0\u12B2-\u12B5\u12B8-\u12BE\u12C0\u12C2-\u12C5\u12C8-\u12D6\u12D8-\u1310\u1312-\u1315\u1318-\u135A\u1380-\u138F\u13A0-\u13F5\u13F8-\u13FD\u1401-\u166C\u166F-\u167F\u1681-\u169A\u16A0-\u16EA\u16EE-\u16F8\u1700-\u1711\u171F-\u1731\u1740-\u1751\u1760-\u176C\u176E-\u1770\u1780-\u17B3\u17D7\u17DC\u1820-\u1878\u1880-\u18A8\u18AA\u18B0-\u18F5\u1900-\u191E\u1950-\u196D\u1970-\u1974\u1980-\u19AB\u19B0-\u19C9\u1A00-\u1A16\u1A20-\u1A54\u1AA7\u1B05-\u1B33\u1B45-\u1B4C\u1B83-\u1BA0\u1BAE\u1BAF\u1BBA-\u1BE5\u1C00-\u1C23\u1C4D-\u1C4F\u1C5A-\u1C7D\u1C80-\u1C8A\u1C90-\u1CBA\u1CBD-\u1CBF\u1CE9-\u1CEC\u1CEE-\u1CF3\u1CF5\u1CF6\u1CFA\u1D00-\u1DBF\u1E00-\u1F15\u1F18-\u1F1D\u1F20-\u1F45\u1F48-\u1F4D\u1F50-\u1F57\u1F59\u1F5B\u1F5D\u1F5F-\u1F7D\u1F80-\u1FB4\u1FB6-\u1FBC\u1FBE\u1FC2-\u1FC4\u1FC6-\u1FCC\u1FD0-\u1FD3\u1FD6-\u1FDB\u1FE0-\u1FEC\u1FF2-\u1FF4\u1FF6-\u1FFC\u2071\u207F\u2090-\u209C\u2102\u2107\u210A-\u2113\u2115\u2118-\u211D\u2124\u2126\u2128\u212A-\u2139\u213C-\u213F\u2145-\u2149\u214E\u2160-\u2188\u2C00-\u2CE4\u2CEB-\u2CEE\u2CF2\u2CF3\u2D00-\u2D25\u2D27\u2D2D\u2D30-\u2D67\u2D6F\u2D80-\u2D96\u2DA0-\u2DA6\u2DA8-\u2DAE\u2DB0-\u2DB6\u2DB8-\u2DBE\u2DC0-\u2DC6\u2DC8-\u2DCE\u2DD0-\u2DD6\u2DD8-\u2DDE\u3005-\u3007\u3021-\u3029\u3031-\u3035\u3038-\u303C\u3041-\u3096\u309B-\u309F\u30A1-\u30FA\u30FC-\u30FF\u3105-\u312F\u3131-\u318E\u31A0-\u31BF\u31F0-\u31FF\u3400-\u4DBF\u4E00-\uA48C\uA4D0-\uA4FD\uA500-\uA60C\uA610-\uA61F\uA62A\uA62B\uA640-\uA66E\uA67F-\uA69D\uA6A0-\uA6EF\uA717-\uA71F\uA722-\uA788\uA78B-\uA7DC\uA7F1-\uA801\uA803-\uA805\uA807-\uA80A\uA80C-\uA822\uA840-\uA873\uA882-\uA8B3\uA8F2-\uA8F7\uA8FB\uA8FD\uA8FE\uA90A-\uA925\uA930-\uA946\uA960-\uA97C\uA984-\uA9B2\uA9CF\uA9E0-\uA9E4\uA9E6-\uA9EF\uA9FA-\uA9FE\uAA00-\uAA28\uAA40-\uAA42\uAA44-\uAA4B\uAA60-\uAA76\uAA7A\uAA7E-\uAAAF\uAAB1\uAAB5\uAAB6\uAAB9-\uAABD\uAAC0\uAAC2\uAADB-\uAADD\uAAE0-\uAAEA\uAAF2-\uAAF4\uAB01-\uAB06\uAB09-\uAB0E\uAB11-\uAB16\uAB20-\uAB26\uAB28-\uAB2E\uAB30-\uAB5A\uAB5C-\uAB69\uAB70-\uABE2\uAC00-\uD7A3\uD7B0-\uD7C6\uD7CB-\uD7FB\uF900-\uFA6D\uFA70-\uFAD9\uFB00-\uFB06\uFB13-\uFB17\uFB1D\uFB1F-\uFB28\uFB2A-\uFB36\uFB38-\uFB3C\uFB3E\uFB40\uFB41\uFB43\uFB44\uFB46-\uFBB1\uFBD3-\uFD3D\uFD50-\uFD8F\uFD92-\uFDC7\uFDF0-\uFDFB\uFE70-\uFE74\uFE76-\uFEFC\uFF21-\uFF3A\uFF41-\uFF5A\uFF66-\uFFBE\uFFC2-\uFFC7\uFFCA-\uFFCF\uFFD2-\uFFD7\uFFDA-\uFFDC",
    xn =
      "\xB7\u0300-\u036F\u0387\u0483-\u0487\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7\u0610-\u061A\u064B-\u0669\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u06F0-\u06F9\u0711\u0730-\u074A\u07A6-\u07B0\u07C0-\u07C9\u07EB-\u07F3\u07FD\u0816-\u0819\u081B-\u0823\u0825-\u0827\u0829-\u082D\u0859-\u085B\u0897-\u089F\u08CA-\u08E1\u08E3-\u0903\u093A-\u093C\u093E-\u094F\u0951-\u0957\u0962\u0963\u0966-\u096F\u0981-\u0983\u09BC\u09BE-\u09C4\u09C7\u09C8\u09CB-\u09CD\u09D7\u09E2\u09E3\u09E6-\u09EF\u09FE\u0A01-\u0A03\u0A3C\u0A3E-\u0A42\u0A47\u0A48\u0A4B-\u0A4D\u0A51\u0A66-\u0A71\u0A75\u0A81-\u0A83\u0ABC\u0ABE-\u0AC5\u0AC7-\u0AC9\u0ACB-\u0ACD\u0AE2\u0AE3\u0AE6-\u0AEF\u0AFA-\u0AFF\u0B01-\u0B03\u0B3C\u0B3E-\u0B44\u0B47\u0B48\u0B4B-\u0B4D\u0B55-\u0B57\u0B62\u0B63\u0B66-\u0B6F\u0B82\u0BBE-\u0BC2\u0BC6-\u0BC8\u0BCA-\u0BCD\u0BD7\u0BE6-\u0BEF\u0C00-\u0C04\u0C3C\u0C3E-\u0C44\u0C46-\u0C48\u0C4A-\u0C4D\u0C55\u0C56\u0C62\u0C63\u0C66-\u0C6F\u0C81-\u0C83\u0CBC\u0CBE-\u0CC4\u0CC6-\u0CC8\u0CCA-\u0CCD\u0CD5\u0CD6\u0CE2\u0CE3\u0CE6-\u0CEF\u0CF3\u0D00-\u0D03\u0D3B\u0D3C\u0D3E-\u0D44\u0D46-\u0D48\u0D4A-\u0D4D\u0D57\u0D62\u0D63\u0D66-\u0D6F\u0D81-\u0D83\u0DCA\u0DCF-\u0DD4\u0DD6\u0DD8-\u0DDF\u0DE6-\u0DEF\u0DF2\u0DF3\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u0E50-\u0E59\u0EB1\u0EB4-\u0EBC\u0EC8-\u0ECE\u0ED0-\u0ED9\u0F18\u0F19\u0F20-\u0F29\u0F35\u0F37\u0F39\u0F3E\u0F3F\u0F71-\u0F84\u0F86\u0F87\u0F8D-\u0F97\u0F99-\u0FBC\u0FC6\u102B-\u103E\u1040-\u1049\u1056-\u1059\u105E-\u1060\u1062-\u1064\u1067-\u106D\u1071-\u1074\u1082-\u108D\u108F-\u109D\u135D-\u135F\u1369-\u1371\u1712-\u1715\u1732-\u1734\u1752\u1753\u1772\u1773\u17B4-\u17D3\u17DD\u17E0-\u17E9\u180B-\u180D\u180F-\u1819\u18A9\u1920-\u192B\u1930-\u193B\u1946-\u194F\u19D0-\u19DA\u1A17-\u1A1B\u1A55-\u1A5E\u1A60-\u1A7C\u1A7F-\u1A89\u1A90-\u1A99\u1AB0-\u1ABD\u1ABF-\u1ADD\u1AE0-\u1AEB\u1B00-\u1B04\u1B34-\u1B44\u1B50-\u1B59\u1B6B-\u1B73\u1B80-\u1B82\u1BA1-\u1BAD\u1BB0-\u1BB9\u1BE6-\u1BF3\u1C24-\u1C37\u1C40-\u1C49\u1C50-\u1C59\u1CD0-\u1CD2\u1CD4-\u1CE8\u1CED\u1CF4\u1CF7-\u1CF9\u1DC0-\u1DFF\u200C\u200D\u203F\u2040\u2054\u20D0-\u20DC\u20E1\u20E5-\u20F0\u2CEF-\u2CF1\u2D7F\u2DE0-\u2DFF\u302A-\u302F\u3099\u309A\u30FB\uA620-\uA629\uA66F\uA674-\uA67D\uA69E\uA69F\uA6F0\uA6F1\uA802\uA806\uA80B\uA823-\uA827\uA82C\uA880\uA881\uA8B4-\uA8C5\uA8D0-\uA8D9\uA8E0-\uA8F1\uA8FF-\uA909\uA926-\uA92D\uA947-\uA953\uA980-\uA983\uA9B3-\uA9C0\uA9D0-\uA9D9\uA9E5\uA9F0-\uA9F9\uAA29-\uAA36\uAA43\uAA4C\uAA4D\uAA50-\uAA59\uAA7B-\uAA7D\uAAB0\uAAB2-\uAAB4\uAAB7\uAAB8\uAABE\uAABF\uAAC1\uAAEB-\uAAEF\uAAF5\uAAF6\uABE3-\uABEA\uABEC\uABED\uABF0-\uABF9\uFB1E\uFE00-\uFE0F\uFE20-\uFE2F\uFE33\uFE34\uFE4D-\uFE4F\uFF10-\uFF19\uFF3F\uFF65",
    Pr = new RegExp("[" + Bt + "]"),
    Ir = new RegExp("[" + Bt + xn + "]");
  Bt = xn = null;
  var Jn = [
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
    vr = [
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
  function Ot(t, e) {
    let n = 65536;
    for (let i = 0, r = e.length; i < r; i += 2) {
      if (((n += e[i]), n > t)) return !1;
      if (((n += e[i + 1]), n >= t)) return !0;
    }
    return !1;
  }
  function Wn(t) {
    return t < 65
      ? t === 36
      : t <= 90
        ? !0
        : t < 97
          ? t === 95
          : t <= 122
            ? !0
            : t <= 65535
              ? t >= 170 && Pr.test(String.fromCharCode(t))
              : Ot(t, Jn);
  }
  function Vn(t) {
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
                  ? t >= 170 && Ir.test(String.fromCharCode(t))
                  : Ot(t, Jn) || Ot(t, vr);
  }
  function Cr(t) {
    let e = !0;
    for (let n = 0; n < t.length; n++) {
      let i = t.charCodeAt(n);
      if ((i & 64512) === 55296 && n + 1 < t.length) {
        let r = t.charCodeAt(++n);
        (r & 64512) === 56320 && (i = 65536 + ((i & 1023) << 10) + (r & 1023));
      }
      if (e) {
        if (((e = !1), !Wn(i))) return !1;
      } else if (!Vn(i)) return !1;
    }
    return !e;
  }
});
var zn = we((be) => {
  "use strict";
  Object.defineProperty(be, "__esModule", { value: !0 });
  be.isKeyword = Fr;
  be.isReservedWord = Xn;
  be.isStrictBindOnlyReservedWord = Hn;
  be.isStrictBindReservedWord = Br;
  be.isStrictReservedWord = qn;
  var Ft = {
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
    wr = new Set(Ft.keyword),
    Dr = new Set(Ft.strict),
    Or = new Set(Ft.strictBind);
  function Xn(t, e) {
    return (e && t === "await") || t === "enum";
  }
  function qn(t, e) {
    return Xn(t, e) || Dr.has(t);
  }
  function Hn(t) {
    return Or.has(t);
  }
  function Br(t, e) {
    return qn(t, e) || Hn(t);
  }
  function Fr(t) {
    return wr.has(t);
  }
});
var Kn = we((ae) => {
  "use strict";
  Object.defineProperty(ae, "__esModule", { value: !0 });
  Object.defineProperty(ae, "isIdentifierChar", {
    enumerable: !0,
    get: function () {
      return Lt.isIdentifierChar;
    },
  });
  Object.defineProperty(ae, "isIdentifierName", {
    enumerable: !0,
    get: function () {
      return Lt.isIdentifierName;
    },
  });
  Object.defineProperty(ae, "isIdentifierStart", {
    enumerable: !0,
    get: function () {
      return Lt.isIdentifierStart;
    },
  });
  Object.defineProperty(ae, "isKeyword", {
    enumerable: !0,
    get: function () {
      return Je.isKeyword;
    },
  });
  Object.defineProperty(ae, "isReservedWord", {
    enumerable: !0,
    get: function () {
      return Je.isReservedWord;
    },
  });
  Object.defineProperty(ae, "isStrictBindOnlyReservedWord", {
    enumerable: !0,
    get: function () {
      return Je.isStrictBindOnlyReservedWord;
    },
  });
  Object.defineProperty(ae, "isStrictBindReservedWord", {
    enumerable: !0,
    get: function () {
      return Je.isStrictBindReservedWord;
    },
  });
  Object.defineProperty(ae, "isStrictReservedWord", {
    enumerable: !0,
    get: function () {
      return Je.isStrictReservedWord;
    },
  });
  var Lt = Gn(),
    Je = zn();
});
var ai = we((We) => {
  "use strict";
  Object.defineProperty(We, "__esModule", { value: !0 });
  var Mt = Un(),
    Qn = jn(),
    Yn = Kn();
  function Lr() {
    return typeof process == "object" &&
      (process.env.FORCE_COLOR === "0" || process.env.FORCE_COLOR === "false")
      ? !1
      : Mt.isColorSupported;
  }
  var tt = (t, e) => (n) => t(e(n));
  function ti(t) {
    return {
      keyword: t.cyan,
      capitalized: t.yellow,
      jsxIdentifier: t.yellow,
      punctuator: t.yellow,
      number: t.magenta,
      string: t.green,
      regex: t.magenta,
      comment: t.gray,
      invalid: tt(tt(t.white, t.bgRed), t.bold),
      gutter: t.gray,
      marker: tt(t.red, t.bold),
      message: tt(t.red, t.bold),
      reset: t.reset,
    };
  }
  var Mr = ti(Mt.createColors(!0)),
    _r = ti(Mt.createColors(!1));
  function ni(t) {
    return t ? Mr : _r;
  }
  var Ur = new Set(["as", "async", "from", "get", "of", "set"]),
    jr = /\r\n|[\n\r\u2028\u2029]/,
    xr = /^[()[\]{}]$/,
    ii,
    Jr = /^[a-z][\w-]*$/i,
    Wr = function (t, e, n) {
      if (t.type === "name") {
        let i = t.value;
        if (Yn.isKeyword(i) || Yn.isStrictReservedWord(i, !0) || Ur.has(i))
          return "keyword";
        if (Jr.test(i) && (n[e - 1] === "<" || n.slice(e - 2, e) === "</"))
          return "jsxIdentifier";
        let r = String.fromCodePoint(i.codePointAt(0));
        if (r !== r.toLowerCase()) return "capitalized";
      }
      return t.type === "punctuator" && xr.test(t.value)
        ? "bracket"
        : t.type === "invalid" && (t.value === "@" || t.value === "#")
          ? "punctuator"
          : t.type;
    };
  ii = function* (t) {
    let e;
    for (; (e = Qn.default.exec(t));) {
      let n = Qn.matchToToken(e);
      yield { type: Wr(n, e.index, t), value: n.value };
    }
  };
  function ri(t) {
    if (t === "") return "";
    let e = ni(!0),
      n = "";
    for (let { type: i, value: r } of ii(t))
      i in e
        ? (n += r.split(jr).map((s) => e[i](s)).join(`
`))
        : (n += r);
    return n;
  }
  var Zn = !1,
    ei = /\r\n|[\n\r\u2028\u2029]/;
  function Vr(t, e, n, i) {
    let r = Object.assign({ column: 0, line: -1 }, t.start),
      s = Object.assign({}, r, t.end),
      { linesAbove: o = 2, linesBelow: a = 3 } = n || {},
      p = r.line - i,
      d = r.column,
      c = s.line - i,
      u = s.column,
      l = Math.max(p - (o + 1), 0),
      m = Math.min(e.length, c + a);
    (p === -1 && (l = 0), c === -1 && (m = e.length));
    let f = c - p,
      h = {};
    if (f)
      for (let y = 0; y <= f; y++) {
        let g = y + p;
        if (!d) h[g] = !0;
        else if (y === 0) {
          let E = e[g - 1].length;
          h[g] = [d, E - d + 1];
        } else if (y === f) h[g] = [0, u];
        else {
          let E = e[g - y].length;
          h[g] = [0, E];
        }
      }
    else d === u ? (d ? (h[p] = [d, 0]) : (h[p] = !0)) : (h[p] = [d, u - d]);
    return { start: l, end: m, markerLines: h };
  }
  function si(t, e, n = {}) {
    let i = n.forceColor || (Lr() && n.highlightCode),
      r = (n.startLine || 1) - 1,
      s = ni(i),
      o = t.split(ei),
      { start: a, end: p, markerLines: d } = Vr(e, o, n, r),
      c = e.start && typeof e.start.column == "number",
      u = String(p + r).length,
      m = (i ? ri(t) : t)
        .split(ei, p)
        .slice(a, p)
        .map((f, h) => {
          let y = a + 1 + h,
            E = ` ${` ${y + r}`.slice(-u)} |`,
            R = d[y],
            A = !d[y + 1];
          if (R) {
            let S = "";
            if (Array.isArray(R)) {
              let $ = f.slice(0, Math.max(R[0] - 1, 0)).replace(/[^\t]/g, " "),
                v = R[1] || 1;
              ((S = [
                `
 `,
                s.gutter(E.replace(/\d/g, " ")),
                " ",
                $,
                s.marker("^").repeat(v),
              ].join("")),
                A && n.message && (S += " " + s.message(n.message)));
            }
            return [
              s.marker(">"),
              s.gutter(E),
              f.length > 0 ? ` ${f}` : "",
              S,
            ].join("");
          } else return ` ${s.gutter(E)}${f.length > 0 ? ` ${f}` : ""}`;
        }).join(`
`);
    return (
      n.message &&
        !c &&
        (m = `${" ".repeat(u + 1)}${n.message}
${m}`),
      i ? s.reset(m) : m
    );
  }
  function Gr(t, e, n, i = {}) {
    if (!Zn) {
      Zn = !0;
      let s =
        "Passing lineNumber and colNumber is deprecated to @babel/code-frame. Please use `codeFrameColumns`.";
      if (process.emitWarning) process.emitWarning(s, "DeprecationWarning");
      else {
        let o = new Error(s);
        ((o.name = "DeprecationWarning"), console.warn(new Error(s)));
      }
    }
    return ((n = Math.max(n, 0)), si(t, { start: { column: n, line: e } }, i));
  }
  We.codeFrameColumns = si;
  We.default = Gr;
  We.highlight = ri;
});
var oi = Ar(ai(), 1),
  w = class extends Error {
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
      let i = Xr(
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
  Ve = class extends w {};
function Xr(t, e, n) {
  try {
    return (0, oi.codeFrameColumns)(t, e, n);
  } catch (i) {
    return (i instanceof RangeError || i instanceof TypeError, void 0);
  }
}
var Ne = {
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
    tailrec: "tailrec",
    not: "not",
    or: "or",
    par: "par",
    schema: "schema",
    service: "service",
    true: "true",
    ts: "ts",
    when: "when",
  },
  Ge = {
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
  le = {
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
var pi = 4,
  ci = /^\p{ID_Start}$/u,
  di = /^\p{ID_Continue}$/u,
  qr = /^\p{Lu}$/u,
  Hr = (t) => String.fromCodePoint(t.codePointAt(0) ?? 0),
  zr = new Set(["and", "or"]),
  Kr = new Set([
    "default",
    "INDENT",
    "NEWLINE",
    "=",
    "=>",
    "<-",
    "(",
    "[",
    "{",
    ",",
    ":",
    "INTERPOLATION_START",
    "when",
    "match",
    "|",
    "not",
    "and",
    "or",
    "#=",
    "#!",
    "@=",
    "@!",
    "+",
    "-",
    "*",
    "**",
    "/",
    "%",
    "<",
    "<=",
    ">",
    ">=",
    "...",
  ]),
  j = class extends w {
    constructor(e, n) {
      (super(e, n), (this.name = "LexerError"));
    }
  },
  De = class {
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
        if (this.matchAhead("&&")) throw new j(le["&&"], this.currentSpan(2));
        if (this.matchAhead("||")) throw new j(le["||"], this.currentSpan(2));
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
          throw new j(le[n], this.currentSpan(3));
        }
        if (this.matchAhead("==") || this.matchAhead("!=")) {
          let n = this.source.slice(this.offset, this.offset + 2);
          throw new j(le[n], this.currentSpan(2));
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
        if (this.matchAhead("??")) throw new j(le["??"], this.currentSpan(2));
        if (
          this.matchAhead("++") ||
          this.matchAhead("--") ||
          this.matchAhead(":=")
        ) {
          let n = this.source.slice(this.offset, this.offset + 2);
          throw new j(le[n], this.currentSpan(2));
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
            !this.tokens.length ||
            Kr.has(this.tokens[this.tokens.length - 1].type)
              ? this.readRegex()
              : this.emitToken("/", "/", 1);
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
            throw new j(le["!"], this.currentSpan(1));
          case ";":
            throw new j(le[";"], this.currentSpan(1));
          default:
            throw new j(`Unexpected character '${e}'`, this.currentSpan(1));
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
        else if (s === "	") ((n += pi - (n % pi)), this.advance());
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
          throw new j(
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
          : zr.has(n);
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
        return n !== void 0 && ci.test(String.fromCodePoint(n));
      }
      return !1;
    }
    isIdentifierPartAt(e) {
      let n = this.source.codePointAt(e);
      return n !== void 0 && di.test(String.fromCodePoint(n));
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
          throw new j("Unterminated string literal (newline in string)", {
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
        throw new j("Unterminated string literal", {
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
        throw new j("Unterminated template literal", {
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
        throw new j(`Expected '{ ... }' after '${e}'`, this.currentSpan(1));
      this.advance();
      let i = 1,
        r = "",
        s = null,
        o = !1,
        a = !1;
      for (; !this.isAtEnd() && i > 0;) {
        let u = this.advance(),
          l = this.peek();
        if (
          (u ===
            `
` && (this.line++, (this.column = 1), (o = !1)),
          o)
        ) {
          r += u;
          continue;
        }
        if (a) {
          ((r += u),
            u === "*" && l === "/" && ((r += this.advance()), (a = !1)));
          continue;
        }
        if (s) {
          if (((r += u), u === "\\")) {
            r += this.advance();
            continue;
          }
          u === s && (s = null);
          continue;
        }
        if (u === "/" && l === "/") {
          ((r += u + this.advance()), (o = !0));
          continue;
        }
        if (u === "/" && l === "*") {
          ((r += u + this.advance()), (a = !0));
          continue;
        }
        if (u === '"' || u === "'" || u === "`") {
          ((s = u), (r += u));
          continue;
        }
        if (u === "{") {
          (i++, (r += u));
          continue;
        }
        if (u === "}") {
          (i--, i > 0 && (r += u));
          continue;
        }
        r += u;
      }
      if (i !== 0)
        throw new j(`Unterminated '${e} { ... }' block`, {
          start: n,
          end: this.currentPosition(),
        });
      if (r.trim() === "")
        throw new j(`Empty '${e} { ... }' block`, {
          start: n,
          end: this.currentPosition(),
        });
      let p = r.slice(0, r.search(/\S/)),
        d = p.split(`
`),
        c = {
          offset: n.offset + 1 + p.length,
          line: n.line + d.length - 1,
          column:
            d.length === 1
              ? n.column + 1 + p.length
              : d[d.length - 1].length + 1,
        };
      this.tokens.push({
        type: e === "ts" ? "TS_CODE" : "AS_CODE",
        value: r.trim(),
        contentStart: c,
        span: { start: n, end: this.currentPosition() },
      });
    }
    readRegex() {
      let e = this.currentPosition(),
        n = (s) =>
          new j("Invalid regular expression literal: " + s, {
            start: e,
            end: this.currentPosition(),
          });
      this.advance();
      let i = !1,
        r = !1;
      for (; !this.isAtEnd() && !/[\r\n\u2028\u2029]/.test(this.peek());) {
        let s = this.advance();
        if (r) r = !1;
        else if (s === "\\") r = !0;
        else if (s === "[") i = !0;
        else if (s === "]") i = !1;
        else if (s === "/" && !i) {
          let o = this.offset;
          for (
            ;
            /^[\p{ID_Continue}$\u200c\u200d]$/u.test(this.peekCodePoint());
          )
            this.advanceCodePoint();
          let a = this.source.slice(o, this.offset),
            p = this.source.slice(e.offset + 1, o - 1);
          try {
            new RegExp(p, a);
          } catch (d) {
            throw d instanceof SyntaxError ? n(d.message) : d;
          }
          this.tokens.push({
            type: "REGEX",
            value: this.source.slice(e.offset, this.offset),
            span: { start: e, end: this.currentPosition() },
          });
          return;
        }
      }
      throw n(
        i
          ? "Unterminated character class. Expected ']'."
          : "Expected a closing '/' before the end of the line.",
      );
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
        throw new j(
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
          throw new j(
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
      if (Ge[n]) {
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
        throw new j(Ge[n], i);
      }
      if (n === "as" && /^[ \t]*\{/.test(this.source.slice(this.offset))) {
        (this.tokens.push({ type: "as", value: n, span: i }),
          this.readTsCode("as"));
        return;
      }
      if (Ne[n]) {
        if (
          (this.tokens.push({ type: Ne[n], value: n, span: i }), n === "ts")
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
      return ci.test(e);
    }
    isAlphaNumeric(e) {
      return di.test(e);
    }
    isUpperIdentifierStart(e) {
      return qr.test(Hr(e));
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
                let p = this.skipQuotedLookahead(o);
                if (p === null) return !1;
                o = p;
                continue;
              }
              if (a === "(") s++;
              else if (a === ")" && (s--, s === 0)) {
                let p = o + 1;
                for (; this.peekAhead(p) === " ";) p++;
                return (
                  this.peekAhead(p) === ":" ||
                  (this.peekAhead(p) === "=" && this.peekAhead(p + 1) === ">")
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
            "REGEX",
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
            let d = this.peekCodePoint();
            if (!this.isAlphaNumeric(d) && d !== "_" && d !== "-") break;
            a += this.advanceCodePoint();
          }
          e.hasTagName = !0;
          let p = this.isUpperIdentifierStart(a)
            ? "UPPER_IDENTIFIER"
            : "IDENTIFIER";
          this.tokens.push({
            type: p,
            value: a,
            span: { start: o, end: this.currentPosition() },
          });
          return;
        }
        let s = e.kind === "closing_tag" ? "</" : "<";
        throw new j(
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
      throw new j(
        `Unexpected character '${n}' in JSX tag`,
        this.currentSpan(1),
      );
    }
  };
var N = class extends w {
    diagnostics;
    constructor(e, n) {
      (super(e, n), (this.name = "ParseError"));
    }
  },
  Xe =
    "Function block must end with an explicit '=> returnValue'. Multi-statement functions require an explicit return arrow to distinguish returned values from side effects. Use '=> value' or rewrite as an inline single-expression lambda '(args) => expr'. See docs/syntax.md#311-explicit-returns-and-conditional-execution.",
  nt =
    "Effect block must end with an explicit '=> returnValue'. Effect blocks require an explicit return arrow to ensure values are yielded and returned properly. Use '=> value' to return, or '_ <- effect' followed by '=> Void' to discard. See docs/syntax.md#93-the-non-final-expression-rule-and-control-flow-lowering.",
  _t =
    "Non-final bare expression in effect block is not executed. Use '<-' to run an effect or '_ <-' to discard its value. See docs/syntax.md#93-the-non-final-expression-rule-and-control-flow-lowering.";
var it = class {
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
        throw new N(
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
function ui(t, e) {
  let n = e.logical();
  for (; Qr(t);) {
    Yr(t);
    let i = t.previous().type === "|>>";
    t.skipContinuationLayout();
    let r = Zr(t, e);
    if (i && (r.kind === "MatchExpression" || r.kind === "MutBlockExpression"))
      throw new N("'|>>' requires a thunk-taking function", r.span);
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
function Qr(t) {
  if (t.check("|>") || t.check("|>>")) return !0;
  if (t.check("NEWLINE")) {
    let e = 1;
    for (; t.peekAhead(e).type === "NEWLINE";) e++;
    if (t.peekAhead(e).type === "|>" || t.peekAhead(e).type === "|>>")
      return !0;
  }
  return !1;
}
function Yr(t) {
  if (
    !t.match("|>", "|>>") &&
    (t.skipContinuationLayout(), !t.match("|>", "|>>"))
  )
    throw new N("Expected '|>' or '|>>' in pipeline", t.peek().span);
}
function Zr(t, e) {
  return t.match("mut")
    ? e.mut()
    : t.match("match")
      ? e.match(!1)
      : t.match("catch")
        ? e.match(!0)
        : e.logical();
}
function li(t) {
  return (
    typeof t == "object" &&
    t !== null &&
    "kind" in t &&
    typeof t.kind == "string"
  );
}
function Re(t, e) {
  let n = (i, r, s) => {
    if (!i || typeof i != "object") return;
    if (Array.isArray(i)) {
      for (let a = 0; a < i.length; a++) n(i[a], r, s);
      return;
    }
    let o = li(i) ? i : r;
    if (!(li(i) && e(i, r, s) === !1))
      for (let [a, p] of Object.entries(i))
        a !== "span" && p && typeof p == "object" && n(p, o, a);
  };
  n(t);
}
function fi(t, e) {
  function n(a, p) {
    throw new N("Invalid tailrec declaration: " + a, p);
  }
  if (t.kind !== "Identifier" || e.kind !== "FunctionExpression")
    return n("Expected a named function.", t.span);
  let i = t.name,
    r = e.params.length;
  for (let a of e.params)
    (a.name.kind !== "Identifier" || a.isRest || a.defaultValue) &&
      n("Use simple parameters without defaults or rest arguments.", a.span);
  e.returnType?.kind === "EffectTypeNode" &&
    n("Use a synchronous function for tailrec.", e.returnType.span);
  let s = new Set();
  function o(a) {
    if (a.kind === "BlockStatement") {
      for (let p of a.statements)
        (p.kind === "ReturnStatement" && o(p.argument),
          p.kind === "WhenStatement" && p.isEarlyReturn && o(p.consequent));
      a.finalExpression && o(a.finalExpression);
    } else if (a.kind === "MatchExpression" && !a.isCatch && !a.isPipeline) {
      let p = s.size;
      for (let d of a.arms) o(d.body);
      a.tailrecPosition = s.size === p ? "base" : "recursive";
    } else
      a.kind === "CallExpression" &&
        a.callee.kind === "Identifier" &&
        a.callee.name === i &&
        ((a.args.length !== r ||
          a.args.some((p) => p.kind === "SpreadElement")) &&
          n(
            `Expected exactly ${r} arguments in the recursive call to '${i}'.`,
            a.span,
          ),
        s.add(a.callee),
        (a.isTailCall = !0));
  }
  (o(e.body),
    Re(e, (a, p, d) => {
      ((a.kind === "EffectBlockExpression" ||
        a.kind === "EffectTypeNode" ||
        a.kind === "ParBlockExpression" ||
        a.kind === "JsExpression" ||
        a.kind === "TsEscapeExpression" ||
        (a.kind === "UpperIdentifier" && a.name === "Effect")) &&
        n(
          "Effects and foreign code cannot be verified in a tailrec function.",
          a.span,
        ),
        !(a.kind !== "Identifier" || a.name !== i || s.has(a)) &&
          ((p?.kind === "MemberExpression" && d === "property") ||
            (p?.kind === "FieldEntry" && d === "key") ||
            n(
              `'${i}' must be called directly in tail position. Return the call unchanged, with no pending work or shadowing.`,
              a.span,
            )));
    }),
    s.size || n(`'${i}' has no direct recursive call.`, t.span),
    (e.isTailrec = !0));
}
function mi(t) {
  if (t.match("export")) {
    let e = t.previous().span.start;
    if (t.match("default")) return xt(t, e);
    if (Ut(t)) return jt(t, e);
    let n = t.match("js"),
      i = !n && t.match("ts"),
      r = rt(t, n, i);
    if (
      r.kind !== "SchemaDeclaration" &&
      r.kind !== "ErrorDeclaration" &&
      r.kind !== "ServiceDeclaration" &&
      r.kind !== "BindingDeclaration"
    )
      throw new N("Invalid declaration for export", r.span);
    return {
      kind: "ExportDeclaration",
      declaration: r,
      span: { start: e, end: r.span.end },
    };
  }
  return rt(t);
}
function Ut(t) {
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
function jt(t, e) {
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
  let r = Oe(t);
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
function xt(t, e) {
  if (t.hasDefaultExport)
    throw new N("Multiple default exports are not allowed", {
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
function rt(t, e = !1, n = !1) {
  if (t.check("import")) return Jt(t);
  if (n) {
    if (t.check("schema")) return qe(t, !0);
    throw new N("Expected 'schema' after 'export ts'", t.peek().span);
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
    if (t.check("schema")) return qe(t, !0, i);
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
    ? st(t, !0)
    : t.check("schema")
      ? qe(t)
      : t.check("error")
        ? Kt(t)
        : t.check("service")
          ? Qt(t)
          : t.check("when")
            ? t.parseWhenStatement()
            : st(t, e);
}
function Jt(t) {
  let e = t.consume("import", "Expected 'import'").span.start;
  if (t.check("STRING")) {
    let a = Oe(t);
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
    let a = Oe(t);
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
      throw new N("Expected 'as' after '*' in namespace import", t.peek().span);
    (t.advance(), (r = t.parseAnyIdentifier()));
  } else {
    t.consume("{", "Expected '{' or '*' in import declaration");
    let a = () => {
      for (; t.match("NEWLINE") || t.match("INDENT") || t.match("DEDENT"););
    };
    if ((a(), !t.check("}")))
      do {
        let p = !1;
        if (
          t.check("IDENTIFIER") &&
          t.peek().value === "type" &&
          t.peekAhead(1).type !== "," &&
          t.peekAhead(1).type !== "}" &&
          t.peekAhead(1).value !== "as" &&
          (t.advance(), (p = !0), n)
        )
          throw new N(
            "A type-only import cannot contain a type-only specifier",
            t.previous().span,
          );
        let d;
        if (t.match("default")) {
          let l = t.previous();
          d = { kind: "Identifier", name: l.value, span: l.span };
        } else d = t.parseAnyIdentifier();
        let c = d;
        if (t.check("IDENTIFIER") && t.peek().value === "as")
          (t.advance(), (c = t.parseAnyIdentifier()));
        else if (d.name === "default")
          throw new N("A default import specifier requires an alias", d.span);
        s.push({
          kind: "ImportSpecifier",
          isTypeOnly: p,
          imported: d,
          local: c,
          span: { start: d.span.start, end: c.span.end },
        });
        let u = 0;
        for (
          ;
          t.peekAhead(u).type === "NEWLINE" ||
          t.peekAhead(u).type === "INDENT" ||
          t.peekAhead(u).type === "DEDENT";
        )
          u++;
        if (
          ((t.peekAhead(u).type === "," || t.peekAhead(u).type === "}") && a(),
          !t.match(","))
        )
          break;
        a();
      } while (!t.check("}"));
    t.consume("}", "Expected '}' after import specifiers");
  }
  t.consume("from", "Expected 'from' after import specifiers");
  let o = Oe(t);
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
function Oe(t) {
  if (!t.check("STRING"))
    throw new N(
      "Expected a non-interpolated string module specifier",
      t.peek().span,
    );
  return t.parseStringLiteral();
}
function Wt(t, e, n = {}) {
  let i = e === "schema" ? "schema" : e === "error" ? "error" : "service",
    r = t.consume(e, `Expected '${i}'`),
    s = n.start ?? r.span.start,
    o = t.parseUpperIdentifier(),
    a;
  t.check("<") && (a = t.parseTypeParameters());
  let p;
  n.customTag && t.check("STRING") && (p = t.parseStringLiteral());
  let d = !1;
  return (
    n.requireEquals
      ? (t.consume("=", `Expected '=' after ${i} name`), (d = !0))
      : (d = t.match("=")),
    { start: s, id: o, typeParams: a, customTag: p, hasEquals: d }
  );
}
function qe(t, e = !1, n) {
  let i = Wt(t, "schema", { start: n, requireEquals: !0 }),
    r = e ? Vt(t) : Gt(t);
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
function Vt(t) {
  t.skipNewlines();
  let e = t.parseTypeNode();
  return { kind: "TsDerivedSchema", targetType: e, span: e.span };
}
function Gt(t) {
  if ((t.skipNewlines(), t.check("from"))) return Xt(t);
  if (t.check("|") || (t.check("INDENT") && t.peekAhead(1).type === "|")) {
    let n = t.check("INDENT") ? t.peekAhead(2) : t.peekAhead(1);
    return ["STRING", "NUMBER", "true", "false", "{"].includes(n.type)
      ? Ht(t)
      : zt(t);
  }
  if (t.check("{")) return qt(t);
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
function Xt(t) {
  let e = t.consume("from", "Expected 'from'");
  if (
    (t.consume("ts", "Expected 'ts' after 'from'"),
    t.consume("<", "Expected '<' after 'ts'"),
    t.check(">"))
  )
    throw new N("Expected type argument inside 'ts<...>'", t.peek().span);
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
function qt(t) {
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
      throw new N(
        "Optional '?' schema field syntax is disabled in FunkScript; use 'Option<T>' or a default value '= default'",
        t.previous().span,
      );
    t.consume(":", "Expected ':' after field name");
    let o = t.allowDefaultedRecordFields;
    t.allowDefaultedRecordFields = !0;
    let a, p;
    try {
      ((a = t.parseTypeNode()), t.match("|>") && (p = t.parseExpression()));
    } finally {
      t.allowDefaultedRecordFields = o;
    }
    let d;
    (t.match("=") && (d = t.parseExpression()),
      n.push({
        kind: "RecordFieldSchema",
        name: s,
        typeAnnotation: a,
        refinement: p,
        defaultValue: d,
        span: { start: s.span.start, end: (d || p || a).span.end },
      }),
      t.match(","),
      t.skipNewlines());
  }
  (i && t.consume("DEDENT", "Expected unindent after schema fields"),
    t.skipNewlines());
  let r = t.consume("}", "Expected '}' after record schema").span.end;
  return { kind: "RecordSchema", fields: n, span: { start: e, end: r } };
}
function Ht(t) {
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
function zt(t) {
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
            throw new N(
              "Optional '?' variant field syntax is disabled in FunkScript; use 'Option<T>'",
              t.previous().span,
            );
          t.consume(":", "Expected ':' after variant field name");
          let p = t.parseTypeNode();
          o.push({
            kind: "VariantField",
            name: a,
            typeAnnotation: p,
            span: { start: a.span.start, end: p.span.end },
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
function es(t) {
  let e = t.parseIdentifier();
  if (t.match("?"))
    throw new N(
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
function hi(t, e, n) {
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
      throw new N(`Expected ',' or newline between ${n} fields`, t.peek().span);
    t.skipNewlines();
  }
  t.match("DEDENT");
  let r = t.consume("}", `Expected '}' after ${n} fields`);
  if (
    !t.isAtEnd() &&
    !t.check("NEWLINE") &&
    r.span.end.line === t.peek().span.start.line
  )
    throw new N(`Expected newline after ${n} declaration`, t.peek().span);
  return i;
}
function Kt(t) {
  let e = Wt(t, "error");
  if (!e.hasEquals)
    throw new N(
      t.check("(")
        ? "'error' declarations use a braced body. Write 'error Name = { field: Type }'."
        : "Expected '=' after error name",
      t.peek().span,
    );
  if ((t.skipNewlines(), !t.check("{")))
    throw new N("Expected '{' after '=' in error declaration", t.peek().span);
  t.consume("{", "Expected '{' after '='");
  let n = hi(t, es, "error");
  return {
    kind: "ErrorDeclaration",
    id: e.id,
    typeParams: e.typeParams,
    fields: n,
    span: { start: e.start, end: t.previous().span.end },
  };
}
function ts(t) {
  let e = t.peek().span.start,
    n = t.parseIdentifier();
  t.consume(":", "Expected ':' after service member name");
  let i = t.parseFunctionTypeNode();
  if (i.kind !== "FunctionTypeNode")
    throw new N("Expected function type signature for service member", i.span);
  return {
    kind: "ServiceMember",
    name: n,
    typeAnnotation: i,
    span: { start: e, end: i.span.end },
  };
}
function Qt(t) {
  let e = Wt(t, "service", { customTag: !0 });
  if (!e.hasEquals)
    throw new N(
      "'service' declarations use a braced body. Write 'service Name = { method: (...) => Effect<...> }'.",
      t.peek().span,
    );
  if ((t.skipNewlines(), !t.check("{")))
    throw new N("Expected '{' after '=' in service declaration", t.peek().span);
  t.consume("{", "Expected '{' after '='");
  let n = hi(t, ts, "service");
  return {
    kind: "ServiceDeclaration",
    id: e.id,
    typeParams: e.typeParams,
    customTag: e.customTag,
    members: n,
    span: { start: e.start, end: t.previous().span.end },
  };
}
function st(t, e = !1) {
  let n = t.peek().span.start,
    i = t.match("tailrec");
  if (i && (e || t.check("mut")))
    throw new N(
      "Invalid tailrec declaration: Expected an immutable synchronous function.",
      t.previous().span,
    );
  let r = t.match("mut"),
    s;
  if (t.check("{") || t.check("[")) {
    if (((s = t.parseBindingPattern()), r))
      for (let c of t.collectPatternVariables(s)) t.addMutableVariable(c);
  } else ((s = t.parseAnyIdentifier()), r && t.addMutableVariable(s.name));
  let o;
  (s.kind === "Identifier" || s.kind === "UpperIdentifier") &&
    t.check("<") &&
    (o = t.parseTypeParameters());
  let a;
  (t.match(":") && (a = t.parseTypeNode()),
    t.consume("=", "Expected '=' in binding declaration"));
  let p = !1;
  t.match("NEWLINE") && (p = t.match("INDENT"));
  let d = t.parseExpression();
  if ((i && fi(s, d), o)) {
    if (d.kind !== "FunctionExpression")
      throw new N(
        "Generic type parameters require a function initializer",
        o[0].span,
      );
    if (d.typeParams?.length)
      throw new N(
        "Generic type parameters may be declared either after the binding name or before the parameter list, not both",
        o[0].span,
      );
    ((d.typeParams = o),
      (d.span = { start: o[0].span.start, end: d.span.end }));
  }
  return (
    p &&
      (t.skipNewlines(),
      !t.isAtEnd() &&
        !t.check("EOF") &&
        t.consume("DEDENT", "Expected unindent after binding expression")),
    t.consumeNewlineOrEof("Expected newline after binding"),
    {
      kind: "BindingDeclaration",
      isMut: r,
      isJs: e,
      id: s,
      typeAnnotation: a,
      init: d,
      span: { start: n, end: d.span.end },
    }
  );
}
function Yt(t) {
  let e = t.consume("JSX_TAG_OPEN", "Expected '<'").span.start,
    n = gi(t),
    i = [];
  for (
    ;
    !t.check("JSX_TAG_CLOSE") &&
    !t.check("JSX_SLASH_CLOSE") &&
    !t.isAtEnd() &&
    (t.skipNewlines(),
    !(t.check("JSX_TAG_CLOSE") || t.check("JSX_SLASH_CLOSE")));
  )
    (i.push(ns(t)), t.skipNewlines());
  if (t.match("JSX_SLASH_CLOSE")) {
    let u = t.previous();
    return {
      kind: "JSXSelfClosingElement",
      name: n,
      attributes: i,
      span: { start: e, end: u.span.end },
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
    if (t.check("JSX_TAG_OPEN")) o.push(Yt(t));
    else if (t.check("{")) o.push(yi(t));
    else if (t.check("JSX_TEXT")) {
      let u = t.advance(),
        l = u.value;
      if (/^\s*[\r\n]\s*$/.test(l)) continue;
      let m = l.replace(/^\s*[\r\n]+\s*/, "").replace(/\s*[\r\n]+\s*$/, "");
      o.push({ kind: "JSXText", value: m, raw: l, span: u.span });
    } else
      throw new N(
        `Unexpected token '${t.peek().value}' in JSX children`,
        t.peek().span,
      );
  let a = t.consume(
      "JSX_CLOSING_TAG_OPEN",
      `Expected closing tag for <${me(n)}>`,
    ).span.start,
    p = gi(t),
    d = t.consume("JSX_TAG_CLOSE", "Expected '>' to close tag");
  if (!is(n, p))
    throw new N(`Expected closing tag </${me(n)}>, found </${me(p)}>`, p.span);
  let c = {
    kind: "JSXClosingElement",
    name: p,
    span: { start: a, end: d.span.end },
  };
  return {
    kind: "JSXElement",
    openingElement: s,
    children: o,
    closingElement: c,
    span: { start: s.span.start, end: c.span.end },
  };
}
function gi(t) {
  if (t.check("JSX_TAG_CLOSE")) {
    let n = t.peek().span.start;
    return { kind: "Identifier", name: "", span: { start: n, end: n } };
  }
  if (!t.check("IDENTIFIER") && !t.check("UPPER_IDENTIFIER"))
    throw new N(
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
function ns(t) {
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
    throw new N(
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
    else if (t.check("{")) i = yi(t);
    else
      throw new N(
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
function yi(t) {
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
function me(t) {
  switch (t.kind) {
    case "Identifier":
    case "UpperIdentifier":
      return t.name;
    case "MemberExpression":
      return `${me(t.object)}.${t.property.name}`;
    default:
      return "";
  }
}
function is(t, e) {
  return me(t) === me(e);
}
function Ei(t) {
  let e = Zt(t);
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
      e = ss(t, e);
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
function Zt(t) {
  if (t.parsingBraceEffect && t.isAtEnd())
    throw new N("Expected '}' to close effect block", t.peek().span);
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
  if (t.match("REGEX")) {
    let e = t.previous();
    return { kind: "RegexLiteral", raw: e.value, span: e.span };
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
  if (t.match("(")) return rs(t);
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
  if (t.check("{")) return at(t);
  if (t.check("[")) return as(t);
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
      throw new N(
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
  throw new N(
    `Unexpected token '${t.peek().value}' (${t.peek().type})`,
    t.peek().span,
  );
}
function rs(t) {
  let e = t.previous().span.start;
  return t.withNewlineContinuation(() => {
    if ((t.skipContinuationLayout(), t.match(")"))) {
      let { returnType: a, arrowConsumed: p } =
        t.parseOptionalReturnTypeWithArrow();
      if (p || t.match("=>")) {
        let d = t.parseFunctionBody(!0);
        return {
          kind: "FunctionExpression",
          params: [],
          returnType: a,
          body: d,
          span: { start: e, end: d.span.end },
        };
      }
      throw new N(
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
      if (!a) throw new N("Expected a parameter name or pattern", r.span);
      let p = t.parseValueParameter(a, !0, n);
      i && (p.span = { start: i.start, end: p.span.end });
      let d = [p];
      for (; t.matchContinuation(",") && !t.check(")");) {
        t.skipContinuationLayout();
        let m = !1,
          f;
        t.match("...") && ((m = !0), (f = t.previous().span));
        let h;
        t.check("{") || t.check("[")
          ? (h = t.parseBindingPattern())
          : (h = t.parseIdentifier());
        let y = t.parseValueParameter(h, !0, m);
        (f && (y.span = { start: f.start, end: y.span.end }), d.push(y));
      }
      (t.skipContinuationLayout(),
        t.consume(")", "Expected ')' after parameters"),
        t.validateValueParameters(d));
      let { returnType: c, arrowConsumed: u } =
        t.parseOptionalReturnTypeWithArrow();
      if (!u && !t.match("=>"))
        throw new N("Expected '=>' after parameters", t.peek().span);
      let l = t.parseFunctionBody(!0);
      return {
        kind: "FunctionExpression",
        params: d,
        returnType: c,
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
        p = t.expressionToBindingTarget(r);
      if (!p) throw new N("Expected parameter name or pattern", r.span);
      return {
        kind: "FunctionExpression",
        params: [{ kind: "Parameter", name: p, span: r.span }],
        returnType: s,
        body: a,
        span: { start: e, end: a.span.end },
      };
    }
    return r;
  });
}
function ss(t, e) {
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
  let r = at(t);
  return {
    kind: "ServiceLayerExpression",
    service: e,
    implementation: r,
    span: { start: e.span.start, end: r.span.end },
  };
}
function at(t) {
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
function as(t) {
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
        throw new N(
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
function Ae(t) {
  let e = ki(t);
  if (t.match("|")) {
    let n = [e];
    do n.push(ki(t));
    while (t.match("|"));
    return {
      kind: "OrPattern",
      patterns: n,
      span: { start: e.span.start, end: n[n.length - 1].span.end },
    };
  }
  return e;
}
function ki(t) {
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
        do i.push(Ae(t));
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
        p;
      (!s && t.match(":") && (p = Ae(t)),
        n.push({
          kind: "RecordPatternField",
          key: a,
          pattern: p,
          isRest: s || void 0,
          span: { start: o ?? a.span.start, end: p ? p.span.end : a.span.end },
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
      { elements: n, end: i } = Ti(t, "]", "Expected ']' after array pattern");
    return { kind: "ArrayPattern", elements: n, span: { start: e, end: i } };
  }
  if (t.match("(")) {
    let e = t.previous().span.start,
      {
        elements: n,
        sawComma: i,
        end: r,
      } = Ti(t, ")", "Expected ')' after tuple pattern");
    return !i && n.length === 1
      ? n[0]
      : { kind: "ArrayPattern", elements: n, span: { start: e, end: r } };
  }
  throw new N(`Unexpected pattern token '${t.peek().value}'`, t.peek().span);
}
function Ti(t, e, n) {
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
        a = Ae(t);
      i.push({
        kind: "RestPattern",
        argument: a,
        span: { start: o, end: a.span.end },
      });
    } else i.push(Ae(t));
    (t.match(",") && (r = !0), t.skipNewlines());
  }
  let s = t.consume(e, n).span.end;
  return { elements: i, sawComma: r, end: s };
}
function Si(t) {
  let e = Ae(t);
  if (e.kind === "RecordPattern" || e.kind === "ArrayPattern") return e;
  throw new N("Expected object or array pattern", e.span);
}
function He(t) {
  if (t.kind === "Identifier" || t.kind === "UpperIdentifier") return [t.name];
  if (t.kind === "VariablePattern") return [t.name.name];
  if (t.kind === "RecordPattern") {
    let e = [];
    for (let n of t.fields)
      n.pattern ? e.push(...He(n.pattern)) : e.push(n.key.name);
    return e;
  }
  if (t.kind === "ArrayPattern") {
    let e = [];
    for (let n of t.elements) e.push(...He(n));
    return e;
  }
  return t.kind === "RestPattern" ? He(t.argument) : [];
}
function $i(t) {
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
function bi(t) {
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
var ot = class {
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
function he(t) {
  let e = !1;
  t.match("NEWLINE") && (e = t.match("INDENT"));
  let n = t.parseExpression();
  return (e && (t.skipNewlines(), t.match("DEDENT")), n);
}
function Ni(t, e) {
  let { isBraced: n, requireExplicitReturn: i = !1 } = e;
  t.enterScope();
  try {
    let r = t.previous().span.start,
      s = [],
      o,
      a = !1;
    t.skipNewlines();
    let p = n ? t.match("INDENT") : !1,
      d = () =>
        n
          ? t.check("}") || t.check("DEDENT") || t.isAtEnd()
          : t.check("DEDENT") || t.isAtEnd();
    for (; !d() && (t.skipNewlines(), !d());)
      try {
        if (t.check("when")) {
          (s.push(t.parseWhenStatement()), t.skipNewlines());
          continue;
        }
        if (t.match("=>")) {
          let u = t.previous().span.start,
            l = he(t);
          (t.consumeNewlineOrEof(),
            s.push({
              kind: "ReturnStatement",
              argument: l,
              span: { start: u, end: l.span.end },
            }),
            t.skipNewlines());
          continue;
        }
        if (t.isAssignmentStart()) {
          let u = t.parseAssignmentTarget();
          t.consume("=", "Expected '=' in assignment");
          let l = he(t);
          (t.consumeNewlineOrEof(),
            s.push({
              kind: "AssignmentStatement",
              target: u,
              value: l,
              span: { start: u.span.start, end: l.span.end },
            }),
            t.skipNewlines());
          continue;
        }
        if (
          t.check("tailrec") ||
          t.check("mut") ||
          (t.check("IDENTIFIER") &&
            (t.peekAhead(1).type === "=" || t.peekAhead(1).type === ":")) ||
          (t.check("_") && t.peekAhead(1).type === "=") ||
          t.isDestructuringBindingStart()
        ) {
          if (t.check("_")) {
            let u = t.peek().span.start;
            (t.advance(), t.advance());
            let l = he(t);
            (t.consumeNewlineOrEof("Expected newline"),
              s.push({
                kind: "BindingDeclaration",
                isMut: !1,
                id: {
                  kind: "Identifier",
                  name: "_",
                  span: { start: u, end: l.span.end },
                },
                init: l,
                span: { start: u, end: l.span.end },
              }));
          } else {
            let u = t.parseBindingDeclaration();
            if (n) s.push(u);
            else if ((t.skipNewlines(), t.check("DEDENT"))) {
              if (i) throw ((a = !0), new N(Xe, u.span));
              (s.push(u),
                (u.id.kind === "Identifier" ||
                  u.id.kind === "UpperIdentifier") &&
                  (o = u.id));
              break;
            } else s.push(u);
          }
          t.skipNewlines();
          continue;
        }
        let c = t.parseExpression();
        if ((t.skipNewlines(), d())) {
          let u = s.length === 0;
          if (
            i &&
            !u &&
            c.kind !== "MatchExpression" &&
            c.kind !== "EffectBlockExpression"
          )
            throw ((a = !0), new N(Xe, c.span));
          o = c;
          break;
        } else
          s.push({ kind: "ExpressionStatement", expression: c, span: c.span });
      } catch (c) {
        if (c instanceof N) (t.diagnostics.push(c), t.synchronize());
        else throw c;
      }
    if (i && !a && !o && s.at(-1)?.kind !== "ReturnStatement")
      throw new N(Xe, { start: r, end: t.previous().span.end });
    if (n) {
      (p && t.consume("DEDENT", "Expected unindent after brace block"),
        t.skipNewlines());
      let c = t.consume("}", "Expected '}' after block").span.end;
      return {
        kind: "BlockStatement",
        statements: s,
        finalExpression: o,
        span: { start: r, end: c },
      };
    } else {
      t.consume("DEDENT", "Expected unindent after function body");
      let c = {
        kind: "Identifier",
        name: "_error",
        span: { start: t.previous().span.start, end: t.previous().span.end },
      };
      return {
        kind: "BlockStatement",
        statements: s,
        finalExpression: o ?? (s.length === 0 ? c : void 0),
        span: {
          start:
            s[0]?.span.start || (o ? o.span.start : t.previous().span.start),
          end: (o ?? c).span.end,
        },
      };
    }
  } finally {
    t.exitScope();
  }
}
function Ri(t, e = !1) {
  return Ni(t, { isBraced: !0, requireExplicitReturn: e });
}
function en(t, e = !1) {
  return Ni(t, { isBraced: !1, requireExplicitReturn: e });
}
function Ai(t, e = !1) {
  t.functionDepth++;
  try {
    if (t.isBraceBlock())
      throw new N(
        "Braced function bodies are not supported; use indentation or an expression",
        t.peek().span,
      );
    return t.match("NEWLINE")
      ? t.check("match") || t.check("effect")
        ? t.parseExpression()
        : (t.consume("INDENT", "Expected indent for function body block"),
          en(t, e))
      : t.parseExpression();
  } finally {
    t.functionDepth--;
  }
}
function Pi(t) {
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
      throw new N(
        "Early return 'when (...) =>' is rejected outside function context",
        t.previous().span,
      );
    let i = he(t);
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
  throw new N(
    "Expected '=>' or conditional block '{ ... }' after when condition",
    t.peek().span,
  );
}
function Ii(t) {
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
          s = he(t), t.skipNewlines();
          t.match("INDENT") || t.match("DEDENT");
        );
        if (!o() && !t.isAtEnd())
          throw new N(
            "Effect block return must be the final statement",
            s.span,
          );
        break;
      } else if (t.check("when")) r.push(t.parseWhenStatement());
      else if (t.check("_") && t.peekAhead(1).type === "<-") {
        (t.advance(), t.advance());
        let a = he(t);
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
        let p = he(t);
        (t.consumeNewlineOrEof("Expected newline after effect bind"),
          r.push({
            kind: "EffectBindStatement",
            id: a,
            effect: p,
            span: { start: a.span.start, end: p.span.end },
          }));
      } else if (t.isAssignmentStart()) {
        let a = t.parseAssignmentTarget();
        t.consume("=", "Expected '=' in assignment");
        let p = he(t);
        (t.consumeNewlineOrEof(),
          r.push({
            kind: "AssignmentStatement",
            target: a,
            value: p,
            span: { start: a.span.start, end: p.span.end },
          }),
          t.skipNewlines());
        continue;
      } else if (
        t.check("tailrec") ||
        t.check("mut") ||
        (t.check("IDENTIFIER") &&
          (t.peekAhead(1).type === "=" || t.peekAhead(1).type === ":")) ||
        (t.check("_") && t.peekAhead(1).type === "=") ||
        t.isDestructuringBindingStart()
      )
        if (t.check("_")) {
          let a = t.peek().span.start;
          (t.advance(), t.advance());
          let p = he(t);
          (t.consumeNewlineOrEof("Expected newline"),
            r.push({
              kind: "BindingDeclaration",
              isMut: !1,
              id: {
                kind: "Identifier",
                name: "_",
                span: { start: a, end: p.span.end },
              },
              init: p,
              span: { start: a, end: p.span.end },
            }));
        } else {
          let a = t.parseBindingDeclaration();
          r.push(a);
        }
      else {
        let a = t.parseExpression();
        for (t.skipNewlines(); t.match("INDENT") || t.match("DEDENT"););
        throw o() ? new N(nt, a.span) : new N(_t, a.span);
      }
    }
    if ((t.consume("}", "Expected '}' to close effect block"), !s))
      throw new N(nt, { start: e, end: t.previous().span.end });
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
function vi(t) {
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
          throw new N("Par block return must be the final statement", s.span);
        break;
      } else if (t.check("when")) {
        let d = t.advance();
        throw new N(
          "Early return 'when (...) =>' is rejected inside 'par' blocks because it leaves sibling fibers in an ambiguous state",
          d.span,
        );
      } else if (t.check("_") && t.peekAhead(1).type === "<-") {
        (t.advance(), t.advance());
        let d = t.parseExpression();
        (t.consumeNewlineOrEof("Expected newline after discard bind"),
          r.push({
            kind: "EffectDiscardStatement",
            effect: d,
            span: { start: d.span.start, end: d.span.end },
          }));
      } else if (
        (t.check("IDENTIFIER") && t.peekAhead(1).type === "<-") ||
        t.isDestructuringEffectBindStart()
      ) {
        let d =
          t.check("{") || t.check("[")
            ? t.parseBindingPattern()
            : t.parseIdentifier();
        t.consume("<-", "Expected '<-' in effect bind");
        let c = t.parseExpression();
        (t.consumeNewlineOrEof("Expected newline after effect bind"),
          r.push({
            kind: "EffectBindStatement",
            id: d,
            effect: c,
            span: { start: d.span.start, end: c.span.end },
          }));
      } else if (t.check("IDENTIFIER") && t.peekAhead(1).type === "=") {
        let d = t.parseIdentifier();
        t.consume("=", "Expected '=' in assignment");
        let c = t.parseExpression();
        (t.consumeNewlineOrEof("Expected newline after assignment"),
          r.push({
            kind: "BindingDeclaration",
            isMut: !1,
            id: d,
            init: c,
            span: { start: d.span.start, end: c.span.end },
          }));
      } else {
        let d = t.parseExpression();
        (t.consumeNewlineOrEof("Expected newline after effect statement"),
          r.push({
            kind: "EffectDiscardStatement",
            effect: d,
            span: { start: d.span.start, end: d.span.end },
          }));
      }
    }
    i
      ? t.consume("}", "Expected '}' to close par block")
      : t.consume("DEDENT", "Expected dedent to close par block");
    let p = s ?? {
      kind: "RecordExpression",
      entries: r.flatMap((d) =>
        d.kind !== "EffectBindStatement"
          ? []
          : t
              .collectPatternVariables(d.id)
              .map((c) => ({
                kind: "ShorthandEntry",
                key: { kind: "Identifier", name: c, span: d.id.span },
                span: d.id.span,
              })),
      ),
      span: { start: e, end: t.previous().span.end },
    };
    return {
      kind: "ParBlockExpression",
      concurrency: n,
      body: r,
      finalExpression: p,
      hasExplicitReturn: o,
      span: { start: e, end: p.span.end },
    };
  } finally {
    t.exitScope();
  }
}
function Ci(t) {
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
    n.type === "tailrec" ||
    n.type === "mut" ||
    n.type === "=>" ||
    (t.current + e + 1 < t.tokens.length &&
      t.tokens[t.current + e + 1].type === "=")
  )
    return !0;
  for (; t.current + e < t.tokens.length;) {
    let i = t.tokens[t.current + e];
    if (i.type === "}" || i.type === "DEDENT") break;
    if (
      i.type === "=>" ||
      i.type === "when" ||
      i.type === "tailrec" ||
      i.type === "mut"
    )
      return !0;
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
function wi(t) {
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
function Di(t) {
  let e = t.parsePostfix();
  if (e.kind === "Identifier" || e.kind === "IndexExpression") return e;
  if (e.kind === "MemberExpression") {
    let n = [],
      i = e;
    for (; i.kind === "MemberExpression";)
      (n.unshift(i.property), (i = i.object));
    if (i.kind !== "Identifier" && i.kind !== "UpperIdentifier")
      throw new N(
        "Invalid assignment target: member assignment on indexed or complex expressions is not supported",
        e.span,
      );
    return (n.unshift(i), { kind: "DotPathExpression", path: n, span: e.span });
  }
  throw new N("Invalid assignment target", e.span);
}
function K(t) {
  return tn(t);
}
function tn(t) {
  let e = pt(t);
  if (!t.check("|")) return e;
  let n = [e];
  for (; t.match("|");) n.push(pt(t));
  return {
    kind: "UnionTypeNode",
    types: n,
    span: { start: e.span.start, end: n[n.length - 1].span.end },
  };
}
function pt(t) {
  let e = ct(t);
  if (!t.check("&")) return e;
  let n = [e];
  for (; t.match("&");) n.push(ct(t));
  return {
    kind: "IntersectionTypeNode",
    types: n,
    span: { start: e.span.start, end: n[n.length - 1].span.end },
  };
}
function ct(t) {
  let e = t.peek().span.start,
    n;
  if ((t.check("<") && sn(t) && (n = dt(t)), t.check("(")))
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
          let p;
          if (
            (t.check("{") || t.check("[")
              ? (p = t.parseBindingPattern())
              : (p = t.parseIdentifier()),
            t.match("?"))
          )
            throw new N(
              "Optional '?' parameter syntax is disabled in FunkScript; use 'Option<T>' instead",
              t.previous().span,
            );
          t.consume(":", "Expected ':' after param name");
          let d = K(t);
          r.push({
            kind: "Parameter",
            name: p,
            typeAnnotation: d,
            isRest: o ? !0 : void 0,
            span: { start: a ? a.start : p.span.start, end: d.span.end },
          });
        } while (t.match(",") && !t.check(")"));
      if (
        (t.consume(")", "Expected ')'"),
        t.validateValueParameters(r),
        !t.match("=>"))
      )
        throw new N("Expected '=>' in function type", t.peek().span);
      let s = K(t);
      return {
        kind: "FunctionTypeNode",
        typeParams: n,
        params: r,
        returnType: s,
        span: { start: e, end: s.span.end },
      };
    } else {
      let r = t.advance().span.start,
        s = K(t),
        o = t.consume(")", "Expected ')'").span.end,
        a = {
          kind: "ParenthesizedTypeNode",
          typeNode: s,
          span: { start: r, end: o },
        };
      for (; t.match("[");) {
        let p = K(t),
          d = t.consume("]", "Expected ']' after index type").span.end;
        a = {
          kind: "IndexedAccessTypeNode",
          objectType: a,
          indexType: p,
          span: { start: a.span.start, end: d },
        };
      }
      return a;
    }
  if (n)
    throw new N("Expected '(' after generic type parameters", t.peek().span);
  return nn(t);
}
function nn(t) {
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
        let d = t.parseRecordKeyIdentifier();
        if (t.match("?"))
          throw new N(
            "Optional '?' field syntax is disabled in FunkScript; use 'Option<T>' or a default value '= default'",
            t.previous().span,
          );
        t.consume(":", "Expected ':' after field name");
        let c = K(t),
          u = t.match("=") ? t.parseExpression() : void 0;
        if (u && (!t.allowDefaultedRecordFields || t.recordTypeDepth !== 1))
          throw new N(
            "Defaulted record fields are supported only on direct function parameters",
            d.span,
          );
        (o.push({
          kind: "RecordTypeField",
          name: d,
          typeAnnotation: c,
          optional: !1,
          defaultValue: u,
          span: { start: d.span.start, end: (u ?? c).span.end },
        }),
          t.match(","),
          t.skipNewlines());
      }
      (a && t.consume("DEDENT", "Expected unindent in record type"),
        t.skipNewlines());
      let p = t.consume("}", "Expected '}'").span.end;
      return { kind: "RecordTypeNode", fields: o, span: { start: s, end: p } };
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
    return rn(t);
  if (t.check("IDENTIFIER") && t.peek().value === "typeof") {
    let s = t.advance().span.start,
      o = t.parsePrimary();
    for (; t.match(".");) {
      let p = t.parsePropertyIdentifier();
      o = {
        kind: "MemberExpression",
        object: o,
        property: p,
        span: { start: o.span.start, end: p.span.end },
      };
    }
    let a = {
      kind: "TypeQueryNode",
      expr: o,
      span: { start: s, end: o.span.end },
    };
    for (; t.match("[");) {
      let p = K(t),
        d = t.consume("]", "Expected ']' after index type").span.end;
      a = {
        kind: "IndexedAccessTypeNode",
        objectType: a,
        indexType: p,
        span: { start: a.span.start, end: d },
      };
    }
    return a;
  }
  if (!t.check("UPPER_IDENTIFIER"))
    throw new N(
      "Type names must begin with an uppercase letter (for example String or Number); use ts for TypeScript types",
      t.peek().span,
    );
  let e = t.parseUpperIdentifier(),
    n = [e];
  for (; t.match(".");) n.push(t.parsePropertyIdentifier());
  let i;
  if (t.match("<")) {
    i = [];
    do i.push(K(t));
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
    let s = K(t),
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
function rn(t) {
  let e = t.advance().span.start;
  t.consume("<", "Expected '<' after Effect");
  let n = K(t),
    i,
    r;
  return (
    t.match(",") && ((i = K(t)), t.match(",") && (r = K(t))),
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
function Oi(t) {
  let e = t.peek().span.start,
    n = dt(t),
    i = t.parsePrimary();
  if (i.kind !== "FunctionExpression")
    throw new N("Expected a function after generic type parameters", i.span);
  if (i.typeParams?.length)
    throw new N("Generic type parameters may be declared only once", n[0].span);
  return ((i.typeParams = n), (i.span = { start: e, end: i.span.end }), i);
}
function sn(t) {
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
function dt(t) {
  t.consume("<", "Expected '<'");
  let e = [];
  do {
    let n = t.parseUpperIdentifier(),
      i;
    (t.check("IDENTIFIER") &&
      t.peek().value === "extends" &&
      (t.advance(), (i = K(t))),
      e.push({
        kind: "TypeParameter",
        name: n,
        constraint: i,
        span: { start: n.span.start, end: i?.span.end ?? n.span.end },
      }));
  } while (t.match(",") && !t.check(">"));
  return (t.consume(">", "Expected '>'"), e);
}
var Be = class {
  constructor(e, n = "<anonymous>", i = "", r) {
    this.tokens = e;
    this.options = { ...r };
  }
  tokens;
  current = 0;
  diagnostics = [];
  functionDepth = 0;
  scopeStack = new ot();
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
    return Si(this);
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
          if (a instanceof N) (this.diagnostics.push(a), this.synchronize());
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
    return mi(this);
  }
  isExportFrom() {
    return Ut(this);
  }
  parseExportFrom(e) {
    return jt(this, e);
  }
  parseExportDefaultDeclaration(e) {
    return xt(this, e);
  }
  parseDeclaration(e = !1, n = !1) {
    return rt(this, e, n);
  }
  consumeTsCode() {
    return this.consume("TS_CODE", "Expected '{ ... }' after 'ts'");
  }
  parseImportDeclaration() {
    return Jt(this);
  }
  parseImportSource() {
    return Oe(this);
  }
  parseSchemaDeclaration(e = !1, n) {
    return qe(this, e, n);
  }
  parseTsDerivedSchema() {
    return Vt(this);
  }
  parseSchemaBody() {
    return Gt(this);
  }
  parseImportedTsSchema() {
    return Xt(this);
  }
  parseRecordSchema() {
    return qt(this);
  }
  parseStructuralUnionSchema() {
    return Ht(this);
  }
  parseTaggedUnionSchema() {
    return zt(this);
  }
  parseErrorDeclaration() {
    return Kt(this);
  }
  parseServiceDeclaration() {
    return Qt(this);
  }
  parseBindingDeclaration(e = !1) {
    return st(this, e);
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
      throw new N(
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
          throw new N(
            "A rest parameter must be the last parameter in a parameter list",
            e[n].span,
          );
        if (e[n].defaultValue)
          throw new N(
            "A rest parameter cannot have a default value",
            e[n].span,
          );
      }
  }
  parseWhenStatement() {
    return Pi(this);
  }
  parseExpression() {
    return ui(this, {
      logical: () => new it(this).parseLogicalOr(),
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
      throw new N("Expected '=>' in mut block", this.peek().span);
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
    return Ei(this);
  }
  parsePrimary() {
    return Zt(this);
  }
  parseRecordLiteral() {
    return at(this);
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
      throw new N("Expected Effect expression after 'catch'", this.peek().span);
    this.skipNewlines();
    let s = this.match("INDENT"),
      o = [],
      a = new Set(),
      p = (c) => {
        if (c.kind === "OrPattern") return c.patterns.flatMap(p);
        if (
          c.kind !== "ConstructorPattern" ||
          c.args.length > 1 ||
          (c.args.length === 1 &&
            c.args[0].kind !== "VariablePattern" &&
            c.args[0].kind !== "WildcardPattern")
        )
          throw new N(
            "Catch arms require a tag, optionally followed by a single error binding or '_'; guards are not supported",
            c.span,
          );
        return [c];
      },
      d = !e && r === void 0;
    for (; this.match("|");) {
      let c = this.previous().span.start,
        u;
      if (d)
        if (this.match("_"))
          u = { kind: "WildcardPattern", span: this.previous().span };
        else {
          let f = this.parseExpression();
          u = {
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
      else u = this.parsePattern();
      let l;
      if ((this.match("when") && (l = this.parseExpression()), n)) {
        if (l)
          throw new N(
            "Catch arms require a tag, optionally followed by a single error binding or '_'; guards are not supported",
            l.span,
          );
        let f = p(u);
        for (let h of f) {
          let y = h.constructorName.name;
          if (a.has(y)) throw new N("Duplicate tag in catch arms", h.span);
          a.add(y);
        }
      }
      if (!this.match("=>"))
        throw new N("Expected '=>' in match arm", this.peek().span);
      let m = this.parseFunctionBody();
      if (
        (o.push({
          kind: "MatchArm",
          pattern: u,
          guard: l,
          body: m,
          span: { start: c, end: m.span.end },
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
      throw new N("Expected at least one catch arm", this.peek().span);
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
    return Ae(this);
  }
  parseEffectBlock() {
    return Ii(this);
  }
  parseParBlock() {
    return vi(this);
  }
  isBraceBlock() {
    return Ci(this);
  }
  isAssignmentStart() {
    return wi(this);
  }
  parseAssignmentTarget() {
    return Di(this);
  }
  collectPatternVariables(e) {
    return He(e);
  }
  isDestructuringBindingStart() {
    return $i(this);
  }
  isDestructuringEffectBindStart() {
    return bi(this);
  }
  parseFunctionBody(e = !1) {
    return Ai(this, e);
  }
  parseBraceBlock(e = !1) {
    return Ri(this, e);
  }
  parseIndentedBlock(e = !1) {
    return en(this, e);
  }
  parseTypeNode() {
    return K(this);
  }
  parseUnionType() {
    return tn(this);
  }
  parseIntersectionType() {
    return pt(this);
  }
  parseFunctionTypeNode() {
    return ct(this);
  }
  parsePrimaryType() {
    return nn(this);
  }
  parseEffectTypeNode() {
    return rn(this);
  }
  parseGenericFunctionExpression() {
    return Oi(this);
  }
  isGenericCallableStart() {
    return sn(this);
  }
  parseTypeParameters() {
    return dt(this);
  }
  parseJsxElement() {
    return Yt(this);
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
    if (Object.values(Ne).includes(e.type)) {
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
      throw new N(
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
    throw new N(
      `${n} (got '${this.peek().value}', expected ${e})`,
      this.peek().span,
    );
  }
};
function os(t) {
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
        p = n;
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
      e.push([p, n]);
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
function O(t, e) {
  if (
    !t.includes(`
`)
  )
    return t;
  let n = os(t),
    i = " ".repeat(e);
  return t.replace(/\n/g, (r, s) =>
    n.some(([o, a]) => s >= o && s < a) ? r : r + i,
  );
}
function Fe(t) {
  return "  " + O(t, 2);
}
function Bi(t, e) {
  return `[${e.args.map((n) => t.emitExpression(n)).join(", ")}]`;
}
function Fi(t, e) {
  let n = e.params.map((u) => t.emitBindingTarget(u.name)),
    i = n.map((u, l) => `$tail${l}`),
    r = n.map((u, l) => `let ${i[l]}: $TailArgs[${l}] = ${u};`).join(`
`),
    s = n.map((u, l) => `const ${u}: $TailArgs[${l}] = ${i[l]};`).join(`
`),
    o = `[${n.map((u) => "typeof " + u).join(", ")}]`,
    a = !1;
  function p(u) {
    if (u.kind === "BlockStatement") {
      let l = u.statements.map((m) =>
        m.kind === "ReturnStatement"
          ? p(m.argument)
          : m.kind === "WhenStatement" && m.isEarlyReturn
            ? `if (${t.emitExpression(m.condition)}) {
${Fe(p(m.consequent))}
}`
            : t.emitStatement(m),
      );
      return (
        u.finalExpression
          ? l.push(p(u.finalExpression))
          : u.statements.at(-1)?.kind !== "ReturnStatement" &&
            l.push("return;"),
        l.join(`
`)
      );
    }
    if (u.kind === "CallExpression" && u.isTailCall) {
      let l = u.args.map(
          (f, h) =>
            `const $next${h}: $TailArgs[${h}] = ${t.emitExpression(f)};`,
        ),
        m = i.map((f, h) => `${f} = $next${h};`);
      return [...l, ...m, "continue;"].join(`
`);
    }
    if (u.kind === "MatchExpression" && !u.isCatch && !u.isPipeline) {
      if (!u.scrutinee) {
        let l = [];
        for (let m of u.arms) {
          let f = m.pattern,
            h =
              f.kind === "LiteralPattern" && f.literal.kind === "BooleanLiteral"
                ? f.literal.rawExpr
                : void 0;
          if (!h)
            return (
              l.push(`{
${Fe(p(m.body))}
}`),
              l.join(`
`)
            );
          l.push(`if (${t.emitExpression(h)}) {
${Fe(p(m.body))}
}`);
        }
        return (
          l.push('throw new Error("Non-exhaustive match");'),
          l.join(`
`)
        );
      }
      return u.tailrecPosition === "base"
        ? t.emitFunctionBody(u).trimStart()
        : ((a = !0),
          `const $tailResult = ${t.emitExpression(u)};
if ($tailResult instanceof $TailNext) {
  [${i.join(", ")}] = $tailResult.args;
  continue;
}
return $tailResult;`);
    }
    return t.emitFunctionBody(u).trimStart();
  }
  let d = p(e.body);
  return Fe(`type $TailArgs = ${o};
${
  a
    ? `class $TailNext { readonly args: $TailArgs; constructor(args: $TailArgs) { this.args = args; } }
`
    : ""
}${r}
while (true) {
${Fe(s)}
${Fe(d)}
}`);
}
function ze(t) {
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
function Mi(t, e, n, i, r) {
  let s = n.flatMap((g) =>
    g.pattern.kind === "ConstructorPattern"
      ? [g.pattern.constructorName.name]
      : [],
  );
  if (new Set(s).size < 2) return;
  let o = [...t.taggedUnionVariants].filter(
      ([g, E]) => t.taggedUnionParameters.has(g) && s.every((R) => E.has(R)),
    ),
    a = o.filter(([g]) => !g.startsWith("import(")),
    p = a.length ? a : o;
  if (p.length !== 1) return;
  let [d] = p[0],
    c = e ?? r;
  if (
    (c?.kind === "Identifier" && t.localBindingScopes.some((g) => g.has(c.name))
      ? void 0
      : e
        ? t.getTypeNodeForExpression(e)
        : i) ||
    !c ||
    !an(t, c, t.taggedUnionVariants.get(d), new Set())
  )
    return;
  let m = e ? t.emitExpression(e) : "$v",
    f = t.taggedUnionParameters.get(d);
  if (f.length === 0) return `match<${d}>(${m})`;
  if (t.importedTaggedUnionNames.has(d)) {
    let g = f.map(() => "any").join(", "),
      E = f.map((S, $) => `$funkscriptType${$}`),
      R = E.map((S) => `infer ${S}`).join(", "),
      A = `$funkscriptInput extends ${d}<${R}> ? ${d}<${E.join(", ")}> : never`;
    return `match((<$funkscriptInput extends ${d}<${g}>>($value: $funkscriptInput): ${A} => $value as unknown as ${A})(${m}))`;
  }
  let h = t.emitTypeParameters(f, !0),
    y = f.map((g) => g.name.name).join(", ");
  return `match((${h}($value: ${d}<${y}>): ${d}<${y}> => $value)(${m}))`;
}
function an(t, e, n, i) {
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
    let o = Li(t, r.name);
    if (o && !o.isMut && o.init.kind === "FunctionExpression") {
      let a = o.init,
        p = new Set([
          ...i,
          r.name,
          ...a.params.flatMap((c) => t.collectBindingNames(c.name)),
        ]),
        d = a.body.kind === "BlockStatement" ? a.body.finalExpression : a.body;
      if (!d) return !1;
      a.body.kind === "BlockStatement" &&
        t.localBindingScopes.push(ze(a.body.statements));
      try {
        return an(t, d, n, p);
      } finally {
        a.body.kind === "BlockStatement" && t.localBindingScopes.pop();
      }
    }
  }
  if (e.kind !== "Identifier" || i.has(e.name)) return !1;
  let s = Li(t, e.name);
  return !!s && !s.isMut && an(t, s.init, n, new Set([...i, e.name]));
}
function Li(t, e) {
  let n;
  for (
    let i = t.localBindingScopes.length - 1;
    i >= 0 && ((n = t.localBindingScopes[i].get(e)), !n);
    i--
  );
  if (!(!n && t.parameterScopes.some((i) => i.has(e))))
    return n ?? t.bindings.get(e);
}
function _i() {
  return !1;
}
var Ui = { StringLike: 0 };
var ji = "$funkscriptRecordContract";
function xi(t, e) {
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
function ut(t) {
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
function Ji() {
  throw new Error(
    "AssemblyScript blocks ('as { ... }') are not supported in the browser playground.",
  );
}
function on(t) {
  return t.replace(/^(('|"))((?:\.\.?\/).*?)\.(?:funx?|tsx?)\2$/, "$1$3.js$2");
}
function lt(t, e = on(t.source.raw), n = !1) {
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
      let p = a.imported.name,
        d = a.local.name,
        c = t.isTypeOnly || a.isTypeOnly,
        u = c ? "type " : "";
      if (o.has(p)) {
        let l = p === d ? p : `${p} as ${d}`;
        s.push(`${u}${l}`);
      } else if (c) {
        let l = p === d ? p : `${p} as ${d}`;
        r.push(`import type { ${l} } from "effect/${p}";`);
      } else r.push(`import * as ${d} from "effect/${p}";`);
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
function ft(t, e = on(t.source.raw)) {
  let n = t.specifiers
    .map(
      (i) =>
        `${i.isTypeOnly ? "type " : ""}${i.imported.name}${i.imported.name === i.local.name ? "" : ` as ${i.local.name}`}`,
    )
    .join(", ");
  return `export ${t.isTypeOnly ? "type " : ""}{ ${n} } from ${e};`;
}
function mt(t) {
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
function oe(t) {
  return t.kind === "Identifier" || t.kind === "UpperIdentifier"
    ? [t.name]
    : t.kind === "VariablePattern"
      ? [t.name.name]
      : t.kind === "RestPattern"
        ? oe(t.argument)
        : t.kind === "RecordPattern"
          ? t.fields.flatMap((e) => (e.pattern ? oe(e.pattern) : [e.key.name]))
          : t.kind === "ArrayPattern"
            ? t.elements.flatMap((e) => oe(e))
            : [];
}
function ee(t, e) {
  switch (t.kind) {
    case "TypeReferenceNode":
      return e.has(t.name.name) || (t.typeArgs?.some((n) => ee(n, e)) ?? !1);
    case "QualifiedTypeReferenceNode":
      return (
        t.parts.some((n) => e.has(n.name)) ||
        (t.typeArgs?.some((n) => ee(n, e)) ?? !1)
      );
    case "FunctionTypeNode":
      return (
        (t.typeParams?.some(
          (n) => e.has(n.name.name) || !!(n.constraint && ee(n.constraint, e)),
        ) ??
          !1) ||
        t.params.some(
          (n) => n.typeAnnotation !== void 0 && ee(n.typeAnnotation, e),
        ) ||
        ee(t.returnType, e)
      );
    case "EffectTypeNode":
      return [t.success, t.error, t.requirements].some(
        (n) => n !== void 0 && ee(n, e),
      );
    case "RecordTypeNode":
      return t.fields.some((n) => ee(n.typeAnnotation, e));
    case "ArrayTypeNode":
      return ee(t.elementType, e);
    case "UnionTypeNode":
    case "IntersectionTypeNode":
      return t.types.some((n) => ee(n, e));
    case "ParenthesizedTypeNode":
      return ee(t.typeNode, e);
    case "IndexedAccessTypeNode":
      return ee(t.objectType, e) || ee(t.indexType, e);
    case "LiteralTypeNode":
    case "TsEscapeTypeNode":
    case "TypeQueryNode":
      return !1;
  }
}
function Q(t, e) {
  switch (t.kind) {
    case "TypeReferenceNode":
      return t.typeArgs?.length
        ? { ...t, typeArgs: t.typeArgs.map((n) => Q(n, e)) }
        : (e.get(t.name.name) ?? t);
    case "QualifiedTypeReferenceNode":
      return t.typeArgs?.length
        ? { ...t, typeArgs: t.typeArgs.map((n) => Q(n, e)) }
        : t;
    case "FunctionTypeNode":
      return {
        ...t,
        params: t.params.map((n) =>
          n.typeAnnotation
            ? { ...n, typeAnnotation: Q(n.typeAnnotation, e) }
            : n,
        ),
        returnType: Q(t.returnType, e),
      };
    case "EffectTypeNode":
      return {
        ...t,
        success: Q(t.success, e),
        error: t.error ? Q(t.error, e) : void 0,
        requirements: t.requirements ? Q(t.requirements, e) : void 0,
      };
    case "RecordTypeNode":
      return {
        ...t,
        fields: t.fields.map((n) => ({
          ...n,
          typeAnnotation: Q(n.typeAnnotation, e),
        })),
      };
    case "ArrayTypeNode":
      return { ...t, elementType: Q(t.elementType, e) };
    case "UnionTypeNode":
    case "IntersectionTypeNode":
      return { ...t, types: t.types.map((n) => Q(n, e)) };
    case "ParenthesizedTypeNode":
      return { ...t, typeNode: Q(t.typeNode, e) };
    case "IndexedAccessTypeNode": {
      let n = Q(t.objectType, e),
        i = Q(t.indexType, e),
        r = Wi(n),
        s = Wi(i);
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
function Wi(t) {
  for (; t.kind === "ParenthesizedTypeNode";) t = t.typeNode;
  return t;
}
function cs(t, e, n) {
  return t.emitSchemaTypeField(Q(e, n), {
    onUnsupported(i) {
      throw new Ve(
        `'${t.emitTypeNode(i)}' is not a runtime schema-backed type for this generic error field.`,
        e.span,
      );
    },
  });
}
function pn(t, e, n) {
  t.addEffectImport("Schema");
  let i = e.id.name,
    r = n ? "export " : "";
  if (e.typeParams?.length) {
    let d = `${i}$Class`,
      c = `${i}$YieldableError`,
      u = new Map();
    for (let $ of e.typeParams) {
      if (!$.constraint)
        throw new Ve(
          `Generic error '${i}' has unconstrained type parameter '${$.name.name}'.`,
          $.span,
        );
      u.set($.name.name, $.constraint);
    }
    let l = new Set(u.keys()),
      m = [...l].join(", "),
      f = t.emitTypeParameters(e.typeParams),
      h = t.emitTypeParameters(e.typeParams, !0),
      y = e.fields
        .map(
          ($) => `readonly ${$.name.name}: ${t.emitTypeNode($.typeAnnotation)}`,
        )
        .join("; "),
      g = e.fields.map(($) => {
        let v = ee($.typeAnnotation, l)
          ? cs(t, $.typeAnnotation, u)
          : t.emitSchemaTypeField($.typeAnnotation);
        return `  ${$.name.name}: ${v}`;
      }).join(`,
`),
      E = e.fields.map(
        ($) =>
          `  readonly ${$.name.name}: ${t.emitTypeNode($.typeAnnotation)};`,
      ).join(`
`),
      R = g
        ? `{
${g}
}`
        : "{}",
      A = E
        ? `{
  readonly _tag: "${i}";
${E}
}`
        : `{ readonly _tag: "${i}" }`,
      S = y ? `{ ${y} }` : "{}";
    return `${r}class ${d} extends Schema.TaggedError<${d}>()("${i}", ${R}) {}
type ${c} = import("effect/Cause").YieldableError;
${r}interface ${i}${f} extends ${c} ${A}
${r}const ${i} = ${h}(args: ${S}): ${i}<${m}> => new ${d}(args) as unknown as ${i}<${m}>;`;
  }
  let s = e.fields.map(
      (d) => `  ${d.name.name}: ${t.emitSchemaTypeField(d.typeAnnotation)}`,
    ).join(`,
`),
    o = `${i}$Class`,
    a = `${i}$Args`,
    p = s
      ? `{
${s}
}`
      : "{}";
  return `${r}class ${o} extends Schema.TaggedError<${o}>()("${i}", ${p}) {}
${r}type ${i} = InstanceType<typeof ${o}>;
type ${a} = ConstructorParameters<typeof ${o}>[0];
${r}const ${i} = function (args: ${a}): ${i} {
  return new ${o}(args);
} as {
  (args: ${a}): ${i};
  new (args: ${a}): ${i};
};`;
}
function cn(t, e, n) {
  (t.addEffectImport("Context"), t.addEffectImport("Effect"));
  let i = e.id.name,
    r = n ? "export " : "",
    s = e.customTag ? e.customTag.raw : `"app/${i}"`,
    o = e.members.map(
      (p) => `  readonly ${p.name.name}: ${t.emitTypeNode(p.typeAnnotation)};`,
    ).join(`
`);
  if (e.typeParams?.length) {
    let p = t.emitTypeParameters(e.typeParams),
      d = `${i}$Shape`,
      c = `${i}$Class`,
      u = `<${e.typeParams.map(() => "any").join(", ")}>`,
      l = o
        ? `{
${o}
}`
        : "{}";
    return `${r}interface ${d}${p} ${l}
${r}class ${c}${p} extends Context.Service<${c}${u}, ${d}${u}>()(${s}) {}
${r}const ${i} = ${c};
${r}namespace ${i} {
  export type Service = ${d}${u};
}
${r}type ${i}${p} = ${d}${p};`;
  }
  let a = o
    ? `{
${o}
}`
    : "{}";
  return `${r}class ${i} extends Context.Service<${i}, ${a}>()(${s}) {}`;
}
var ye = 0;
function ke(t, e) {
  let n = new Map();
  for (let i of t.fields) {
    let r;
    i.typeAnnotation?.kind === "RecordTypeNode"
      ? (r = i.typeAnnotation)
      : i.typeAnnotation?.kind === "TypeReferenceNode" &&
        e &&
        (r = e(i.typeAnnotation.name.name));
    let s = r ? ke(r, e) : void 0;
    n.set(i.name.name, { optional: !!i.optional, fields: s });
  }
  return n;
}
function q(t, e) {
  if (!e) return !1;
  for (let n of t.fields) {
    if (n.isRest) continue;
    let i = e.get(n.key.name);
    if (
      i?.optional ||
      (n.pattern?.kind === "RecordPattern" &&
        i?.fields &&
        q(n.pattern, i.fields))
    )
      return !0;
  }
  return !1;
}
function Le(t) {
  let {
      pat: e,
      basePath: n,
      fieldsMap: i,
      emitBindingTarget: r,
      addEffectImport: s,
      exp: o = "",
      keyword: a = "const",
      indent: p = "",
      onRecordBinding: d,
    } = t,
    c = [],
    u = (f, h) => {
      s("Option");
      for (let y = 0; y < f.elements.length; y++) {
        let g = f.elements[y];
        if (g.kind === "WildcardPattern" || g.kind === "LiteralPattern")
          continue;
        if (g.kind === "RestPattern") {
          let R = r(g.argument);
          R &&
            c.push(
              `${p}${o}${a} ${R} = Option.map(${h}, ($v) => $v.slice(${y}));`,
            );
          continue;
        }
        let E = `Option.flatMap(${h}, ($v) => Option.fromNullishOr($v[${y}]))`;
        if (g.kind === "RecordPattern") {
          let R = `$funkscriptOpt${ye++}`;
          (c.push(`${p}const ${R} = ${E};`), l(g, R, void 0));
        } else if (g.kind === "ArrayPattern") {
          let R = `$funkscriptOpt${ye++}`;
          (c.push(`${p}const ${R} = ${E};`), u(g, R));
        } else {
          let R = r(g);
          R && c.push(`${p}${o}${a} ${R} = ${E};`);
        }
      }
    },
    l = (f, h, y) => {
      s("Option");
      let g = f.fields.find((E) => E.isRest);
      if (g) {
        let E = f.fields.filter((R) => !R.isRest);
        c.push(
          `${p}${o}${a} ${g.key.name} = Option.map(${h}, ({ ${E.map((R) => `${R.key.name}: _${R.key.name}`).join(", ")}, ...$funkscriptRest }) => $funkscriptRest);`,
        );
      }
      for (let E of f.fields) {
        if (
          E.isRest ||
          E.pattern?.kind === "WildcardPattern" ||
          E.pattern?.kind === "LiteralPattern"
        )
          continue;
        let R = y?.get(E.key.name),
          S =
            R?.optional === !0
              ? `Option.flatMap(${h}, ($v) => Option.fromNullishOr($v.${E.key.name}))`
              : `Option.map(${h}, ($v) => $v.${E.key.name})`;
        if (E.pattern?.kind === "RecordPattern") {
          let $ = `$funkscriptOpt${ye++}`;
          (c.push(`${p}const ${$} = ${S};`), l(E.pattern, $, R?.fields));
        } else if (E.pattern?.kind === "ArrayPattern") {
          let $ = `$funkscriptOpt${ye++}`;
          (c.push(`${p}const ${$} = ${S};`), u(E.pattern, $));
        } else {
          let $ = E.pattern ? r(E.pattern) : E.key.name;
          $ && c.push(`${p}${o}${a} ${$} = ${S};`);
        }
      }
    },
    m = (f, h, y) => {
      let g = f.fields.find((E) => E.isRest);
      if (g) {
        let E = f.fields.filter((A) => !A.isRest),
          R = `$funkscriptRest${ye++}`;
        (c.push(
          `${p}const { ${E.map((A) => `${A.key.name}: _${A.key.name}`).join(", ")}, ...${R} } = ${h};`,
        ),
          c.push(`${p}${o}${a} ${g.key.name} = ${R};`));
      }
      for (let E of f.fields) {
        if (
          E.isRest ||
          E.pattern?.kind === "WildcardPattern" ||
          E.pattern?.kind === "LiteralPattern"
        )
          continue;
        let R = y?.get(E.key.name),
          A = R?.optional === !0,
          S = `${h}.${E.key.name}`;
        if (E.pattern?.kind === "RecordPattern")
          if (A) {
            let $ = `$funkscriptOpt${ye++}`;
            (s("Option"),
              c.push(`${p}const ${$} = Option.fromNullishOr(${S});`),
              l(E.pattern, $, R?.fields));
          } else m(E.pattern, S, R?.fields);
        else if (E.pattern?.kind === "ArrayPattern")
          if (A) {
            let $ = `$funkscriptOpt${ye++}`;
            (s("Option"),
              c.push(`${p}const ${$} = Option.fromNullishOr(${S});`),
              u(E.pattern, $));
          } else {
            let $ = r(E.pattern);
            $ && c.push(`${p}${o}${a} ${$} = ${S};`);
          }
        else {
          let $ = E.pattern ? r(E.pattern) : E.key.name;
          if (!$) continue;
          A
            ? (s("Option"),
              c.push(`${p}${o}${a} ${$} = Option.fromNullishOr(${S});`))
            : (c.push(`${p}${o}${a} ${$} = ${S};`),
              R?.fields && d?.($, R.fields));
        }
      }
    };
  return (m(e, n, i), c);
}
function Vi(t, e) {
  let n = t.getRecordTypeNode?.(e) ?? t.recordContracts.get(e);
  return n?.kind === "RecordTypeNode" ? n : void 0;
}
function Ee(t, e) {
  let n = e;
  n?.kind === "TypeReferenceNode" && (n = Vi(t, n.name.name));
  let i = n?.kind === "RecordTypeNode" ? n : void 0,
    r = i ? ke(i, (s) => Vi(t, s)) : void 0;
  return { recordType: i, fields: r };
}
function Gi(t, e, n) {
  return e.kind === "TypeReferenceNode" && t.recordContracts.has(e.name.name)
    ? `${e.name.name}DecodeChecked(${n})`
    : `Schema.decodeUnknownSync(${t.emitSchemaTypeField(e)})(${n})`;
}
function ds(t, e) {
  if (e.typeAnnotation) {
    let n = Ee(t, e.typeAnnotation);
    if (n.fields) return n.fields;
  }
  if (e.init.kind === "Identifier") {
    let n = t.recordFields(e.init.name);
    if (n) return n;
    let i = Ee(t, t.getTypeNodeForExpression?.(e.init));
    if (i.fields) return i.fields;
  }
  if (e.init.kind === "MemberExpression") {
    let n = t.recordField?.(e.init);
    if (n?.fields) return n.fields;
    let i = Ee(t, t.getTypeNodeForExpression?.(e.init));
    if (i.fields) return i.fields;
  }
  if (e.init.kind === "RecordExpression") return Xi(t, e);
}
function Xi(t, e) {
  if (!e.isMut) {
    if (e.typeAnnotation) {
      let n = Ee(t, e.typeAnnotation);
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
function dn(t, e, n = !1) {
  let i = t.parameterScopes.at(-1),
    r =
      e.id.kind === "Identifier" || e.id.kind === "UpperIdentifier"
        ? e.id.name
        : void 0;
  if (r) {
    i && i.set(r, t.isOptionalValue(e.init));
    let g = Xi(t, e);
    t.recordScopes.at(-1)?.set(r, g);
    let E = e.typeAnnotation ? void 0 : t.getTypeNodeForExpression?.(e.init),
      R = E?.kind === "TypeReferenceNode" && E.name.name === "JSNullish",
      A =
        E?.kind === "FunctionTypeNode" &&
        E.returnType.kind === "TypeReferenceNode" &&
        E.returnType.name.name === "JSNullish";
    (t.variableTypeScopes
      .at(-1)
      ?.set(r, e.typeAnnotation ?? (R || A ? E : void 0)),
      mt(e.typeAnnotation) || t.isPrimitive(e.init)
        ? t.primitiveIdentifiers.add(r)
        : t.primitiveIdentifiers.delete(r));
  }
  let s = e.id.kind === "RecordPattern" ? ds(t, e) : void 0;
  if (e.id.kind === "RecordPattern" && s)
    for (let g of e.id.fields) {
      if (g.isRest) continue;
      let E =
          g.pattern?.kind === "VariablePattern"
            ? g.pattern.name.name
            : g.key.name,
        R = s.get(g.key.name),
        A = !!R?.optional;
      (i && i.set(E, A), R?.fields && t.recordScopes.at(-1)?.set(E, R.fields));
    }
  let o = oe(e.id),
    a = n && o.length > 0 ? "export " : "",
    p = e.isMut ? "let" : "const",
    d = e.typeAnnotation ? `: ${t.emitTypeNode(e.typeAnnotation)}` : "";
  if (e.id.kind === "RecordPattern" && s && q(e.id, s)) {
    t.addEffectImport("Option");
    let g = oe(e.id),
      E =
        e.init.kind === "Identifier" &&
        !g.includes(e.init.name) &&
        !e.typeAnnotation &&
        !e.isJs,
      R = "",
      A = "",
      S = e.isJs
        ? `Effect.runPromise(${t.emitExpression(e.init)})`
        : t.emitBindingValue(e.init, !!e.typeAnnotation);
    E
      ? (R = e.init.name)
      : ((R = `$funkscriptDestructure${ye++}`),
        (A = `const ${R}${d} = ${S};
`));
    let $ = Le({
      pat: e.id,
      basePath: R,
      fieldsMap: s,
      emitBindingTarget: (v) => t.emitBindingTarget(v),
      addEffectImport: (v) => t.addEffectImport(v),
      exp: a,
      keyword: p,
    });
    return `${A}${$.join(`
`)}`;
  }
  let c = t.emitBindingTarget(e.id);
  if (e.isJs) {
    if ((t.addEffectImport("Effect"), e.init.kind === "FunctionExpression")) {
      let g = e.init,
        E = g.params.flatMap((k, T) => {
          if (k.name.kind === "Identifier") {
            if (!k.typeAnnotation) return [];
            let I = k.name.name;
            return [`  ${I} = ${Gi(t, k.typeAnnotation, I)};`];
          }
          if (k.name.kind === "RecordPattern") {
            let I = `$funkscriptParam${T}`;
            if (!k.typeAnnotation)
              return [`  const ${t.emitBindingTarget(k.name)} = ${I};`];
            let C = k.typeAnnotation,
              D = `$funkscriptDecoded${T}`,
              _ = `  const ${D} = ${Gi(t, C, I)};`,
              { fields: U } = Ee(t, C);
            return q(k.name, U)
              ? [_]
              : [_, `  const ${t.emitBindingTarget(k.name)} = ${D};`];
          }
          return [];
        }).join(`
`),
        R = g.params.flatMap((k, T) => {
          if (k.name.kind === "RecordPattern") {
            let { fields: I } = Ee(t, k.typeAnnotation);
            if (q(k.name, I)) {
              t.addEffectImport("Option");
              let C = k.typeAnnotation
                ? `$funkscriptDecoded${T}`
                : `$funkscriptParam${T}`;
              return Le({
                pat: k.name,
                basePath: C,
                fieldsMap: I,
                emitBindingTarget: (D) => t.emitBindingTarget(D),
                addEffectImport: (D) => t.addEffectImport(D),
                indent: "  ",
              });
            }
          }
          return [];
        });
      (E || R.length > 0) && t.addEffectImport("Schema");
      let A = new Set(t.primitiveIdentifiers);
      for (let k of g.params) {
        let T = mt(k.typeAnnotation);
        for (let I of oe(k.name))
          T ? t.primitiveIdentifiers.add(I) : t.primitiveIdentifiers.delete(I);
      }
      let S = g.params
          .map((k, T) => {
            let I = k.isRest ? "..." : "",
              C = t.emitBindingTarget(k.name);
            k.name.kind === "RecordPattern" && (C = `$funkscriptParam${T}`);
            let D = k.typeAnnotation
                ? `: ${t.emitTypeNode(k.typeAnnotation)}`
                : "",
              _ = k.defaultValue
                ? ` = ${t.emitExpression(k.defaultValue)}`
                : "";
            return `${I}${C}${D}${_}`;
          })
          .join(", "),
        $ = [],
        v = [],
        P = [],
        L = new Map();
      for (let k = 0; k < g.params.length; k++) {
        let T = g.params[k];
        if (T.name.kind === "Identifier") {
          let I = T.name.name;
          if (($.push([I, !1]), T.typeAnnotation?.kind === "RecordTypeNode")) {
            let C = new Map();
            (T.typeAnnotation.fields.forEach((D) => {
              let _ = D.defaultValue ? `${I}$${D.name.name}` : void 0;
              D.defaultValue &&
                (t.requireWithDefault(),
                P.push(
                  `  const ${_} = withDefault(${I}.${D.name.name}, ${t.emitExpression(D.defaultValue)});`,
                ));
              let U =
                D.typeAnnotation?.kind === "RecordTypeNode"
                  ? ke(D.typeAnnotation)
                  : void 0;
              C.set(D.name.name, {
                optional: !!D.optional,
                defaultBinding: _,
                fields: U,
              });
            }),
              L.set(T.name.name, C));
          } else if (
            T.typeAnnotation?.kind === "TypeReferenceNode" &&
            t.recordContracts.has(T.typeAnnotation.name.name)
          ) {
            let C = t.recordContracts.get(T.typeAnnotation.name.name);
            C?.kind === "RecordTypeNode" && L.set(T.name.name, ke(C));
          }
        } else if (T.name.kind === "RecordPattern") {
          let { recordType: I, fields: C } = Ee(t, T.typeAnnotation);
          if (q(T.name, C)) {
            let D = (_, U, G, J = !1) => {
              for (let x of _.fields) {
                if (x.isRest) {
                  ($.push([x.key.name, J]), v.push([x.key.name, void 0]));
                  continue;
                }
                let X = U?.get(x.key.name),
                  Z = J || X?.optional === !0,
                  ne =
                    G?.kind === "RecordTypeNode"
                      ? G.fields.find((ue) => ue.name.name === x.key.name)
                          ?.typeAnnotation
                      : void 0;
                if (x.pattern?.kind === "RecordPattern") {
                  let ue = Ee(t, ne).recordType;
                  D(x.pattern, X?.fields, ue, Z);
                } else if (x.pattern?.kind === "ArrayPattern") {
                  let ue =
                    ne?.kind === "ArrayTypeNode" ? ne.elementType : void 0;
                  for (let kr of x.pattern.elements)
                    for (let Ln of oe(kr)) ($.push([Ln, Z]), v.push([Ln, ue]));
                } else {
                  let ue = x.pattern
                    ? x.pattern.kind === "VariablePattern"
                      ? x.pattern.name.name
                      : t.emitBindingTarget(x.pattern)
                    : x.key.name;
                  ($.push([ue, Z]),
                    !Z && X?.fields && L.set(ue, X.fields),
                    ne && v.push([ue, ne]));
                }
              }
            };
            D(T.name, C, I);
            continue;
          }
        }
        for (let I of oe(T.name)) v.push([I, T.typeAnnotation]);
      }
      (t.parameterScopes.push(new Map($)),
        t.variableTypeScopes.push(new Map(v)),
        t.recordScopes.push(L));
      let z = [E, ...P, ...R].filter(Boolean).join(`
`),
        b = z
          ? `${z}
`
          : "";
      try {
        if (g.body.kind === "BlockStatement") {
          let k = g.body.finalExpression
            ? t.emitExpression(g.body.finalExpression)
            : "undefined";
          if (g.body.statements.length === 0)
            return `${a}${p} ${c} = async (${S}) => {
${b}  return Effect.runPromise(${k});
};`;
          let T = g.body.statements.map((I) => "    " + t.emitStatement(I))
            .join(`
`);
          return `${a}${p} ${c} = async (${S}) => {
${b}  return Effect.runPromise(Effect.gen(function* () {
${T}
    return ${k};
  }));
};`;
        }
        return `${a}${p} ${c} = async (${S}) => {
${b}  return Effect.runPromise(${t.emitExpression(g.body)});
};`;
      } finally {
        ((t.primitiveIdentifiers = A),
          t.recordScopes.pop(),
          t.parameterScopes.pop(),
          t.variableTypeScopes.pop());
      }
    }
    return `${a}${p} ${c}${d} = Effect.runPromise(${t.emitExpression(e.init)});`;
  }
  let u =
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
      u !== void 0 &&
      e.init.kind === "FunctionExpression" &&
      (e.init.returnType?.kind === "EffectTypeNode" ||
        e.init.body.kind === "EffectBlockExpression" ||
        (e.init.body.kind === "BlockStatement" &&
          e.init.body.finalExpression?.kind === "EffectBlockExpression") ||
        f),
    y;
  return (
    h && e.init.kind === "FunctionExpression" && u
      ? (t.addEffectImport("Effect"),
        (y = t.emitNamedEffectFunction(e.init, u)))
      : (y = t.emitBindingValue(e.init, !!e.typeAnnotation)),
    `${a}${p} ${c}${d} = ${y};`
  );
}
function un(t, e, n = !1) {
  switch (e.kind) {
    case "ImportDeclaration":
      return lt(
        e,
        t.preserveFunImports ? e.source.raw : void 0,
        t.modularEffectImports,
      );
    case "ExportFromDeclaration":
      return ft(e, t.preserveFunImports ? e.source.raw : void 0);
    case "ExportDeclaration":
      return un(t, e.declaration, !0);
    case "ExportDefaultDeclaration":
      return `export default ${t.emitExpression(e.expression)};`;
    case "SchemaDeclaration":
      return t.emitSchemaDeclaration(e, n);
    case "ErrorDeclaration":
      return pn(t, e, n);
    case "ServiceDeclaration":
      return cn(t, e, n);
    case "BindingDeclaration":
      return dn(t, e, n);
    case "WhenStatement":
      return t.emitWhenStatement(e);
    case "TsEscapeDeclaration":
      return (
        e.code +
        `
`
      );
    case "AsDeclaration":
      return (t.addEffectImport("Effect"), t.addEffectImport("Scope"), Ji(e));
  }
}
function Ke(t) {
  switch (t.kind) {
    case "Identifier":
    case "UpperIdentifier":
      return t.name;
    case "MemberExpression":
      return `${Ke(t.object)}.${t.property.name}`;
    default:
      return "";
  }
}
function ht(t, e) {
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
function ln(t, e) {
  return `{${t.emitExpression(e.expression)}}`;
}
function fn(t) {
  return t.value.replace(/[>}]/g, (e) => (e === ">" ? '{">"}' : '{"}"}'));
}
function mn(t, e) {
  switch (e.kind) {
    case "JSXText":
      return fn(e);
    case "JSXExpressionContainer":
      return ln(t, e);
    case "JSXElement":
      return hn(t, e);
    case "JSXSelfClosingElement":
      return gn(t, e);
  }
}
function hn(t, e) {
  let n = Ke(e.openingElement.name),
    i = e.openingElement.attributes.map((p) => ht(t, p)).join(" "),
    r = i.length > 0 ? ` ${i}` : "",
    s = n === "" ? "<>" : `<${n}${r}>`,
    o = n === "" ? "</>" : `</${n}>`,
    a = e.children.map((p) => mn(t, p)).join("");
  return `${s}${a}${o}`;
}
function gn(t, e) {
  let n = Ke(e.name),
    i = e.attributes.map((s) => ht(t, s)).join(" "),
    r = i.length > 0 ? ` ${i}` : "";
  return n === "" ? `<${r} />` : `<${n}${r} />`;
}
var Hi = new Set([
  "Error",
  "TypeError",
  "RangeError",
  "SyntaxError",
  "ReferenceError",
  "URIError",
  "EvalError",
]);
function zi(t, e) {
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
function qi(t) {
  return !(!t || t.kind === "VariablePattern" || t.kind === "WildcardPattern");
}
function pe(t, e) {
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
    if (Hi.has(e.constructorName.name)) {
      if (e.args.length === 0) return `P.instanceOf(${e.constructorName.name})`;
      if (e.args.length === 1)
        return `P.intersection(P.instanceOf(${e.constructorName.name}), { message: ${pe(t, e.args[0])} })`;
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
        return `{ _tag: "Some", value: ${pe(t, i)} }`;
      if (i.kind === "RecordPattern") {
        let r = i.fields.filter((s) => !s.isRest && qi(s.pattern));
        if (r.length > 0)
          return `{ _tag: "Some", value: { ${r.map((o) => `${o.key.name}: ${pe(t, o.pattern)}`).join(", ")} } }`;
      }
    }
    let n = t.getVariantFields?.(e.constructorName.name);
    if (n && n.length === e.args.length) {
      let i = [];
      for (let r = 0; r < n.length; r++) {
        let s = e.args[r];
        qi(s) && i.push(`${n[r]}: ${pe(t, s)}`);
      }
      if (i.length > 0)
        return `{ _tag: "${e.constructorName.name}", ${i.join(", ")} }`;
    }
    return `{ _tag: "${e.constructorName.name}" }`;
  }
  if (e.kind === "OrPattern")
    return `P.union(${e.patterns.map((i) => pe(t, i)).join(", ")})`;
  if (e.kind === "RecordPattern")
    return `{ ${e.fields
      .filter((i) => !i.isRest)
      .map((i) =>
        !i.pattern || i.pattern.kind === "VariablePattern"
          ? `${i.key.name}: P._`
          : `${i.key.name}: ${pe(t, i.pattern)}`,
      )
      .join(", ")} }`;
  if (e.kind === "ArrayPattern") {
    let n = [];
    for (let i of e.elements)
      i.kind === "RestPattern"
        ? n.push("...P.array()")
        : i.kind === "VariablePattern" || i.kind === "WildcardPattern"
          ? n.push("P._")
          : n.push(pe(t, i));
    return `[${n.join(", ")}]`;
  }
  return "P._";
}
function Te(t, e) {
  let n = [],
    i = e.fields.some((r) => r.isRest);
  for (let r of e.fields)
    if (!r.isRest)
      if (!r.pattern) n.push(r.key.name);
      else if (r.pattern.kind === "VariablePattern")
        n.push(`${r.key.name}: ${r.pattern.name.name}`);
      else if (r.pattern.kind === "RecordPattern") {
        let s = Te(t, r.pattern);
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
function gt(t, e, n, i) {
  if (q(e, n))
    return (
      t.addEffectImport?.("Option"),
      [
        "const { value: $funkscriptSomeInner } = $matched;",
        ...Le({
          pat: e,
          basePath: "$funkscriptSomeInner",
          fieldsMap: n,
          emitBindingTarget: (p) => t.emitBindingTarget(p),
          addEffectImport: (p) => t.addEffectImport?.(p),
        }),
      ].join(`
    `)
    );
  let r = Te(t, e);
  return r.length === 0
    ? ""
    : `const { value: { ${r.join(", ")} } } = $matched;`;
}
function W(t) {
  if (t.kind === "VariablePattern") return [t.name.name];
  if (t.kind === "ConstructorPattern") {
    let e = [];
    for (let n of t.args) e.push(...W(n));
    return e;
  }
  if (t.kind === "OrPattern")
    return t.patterns.length > 0 ? W(t.patterns[0]) : [];
  if (t.kind === "RecordPattern") {
    let e = [];
    for (let n of t.fields)
      n.pattern ? e.push(...W(n.pattern)) : e.push(n.key.name);
    return e;
  }
  if (t.kind === "ArrayPattern") {
    let e = [];
    for (let n of t.elements) e.push(...W(n));
    return e;
  }
  return t.kind === "RestPattern" ? W(t.argument) : [];
}
function te(t) {
  return t.kind === "WildcardPattern" ||
    t.kind === "LiteralPattern" ||
    t.kind === "VariablePattern"
    ? !0
    : t.kind === "RestPattern"
      ? te(t.argument)
      : t.kind === "ArrayPattern"
        ? t.elements.every((e) => te(e))
        : t.kind === "RecordPattern"
          ? t.fields.every((e) => e.isRest || !e.pattern || te(e.pattern))
          : !1;
}
function ce(t) {
  return t.kind === "VariablePattern"
    ? `VAR:${t.name.name}`
    : t.kind === "WildcardPattern" || t.kind === "LiteralPattern"
      ? "_"
      : t.kind === "RestPattern"
        ? `...${ce(t.argument)}`
        : t.kind === "ArrayPattern"
          ? `[${t.elements.map((e, n) => (W(e).length > 0 ? `${n}:${ce(e)}` : "_")).join(",")}]`
          : t.kind === "RecordPattern"
            ? `{${t.fields
                .filter(
                  (n) => n.isRest || !n.pattern || W(n.pattern).length > 0,
                )
                .map((n) =>
                  n.isRest
                    ? `...${n.key.name}`
                    : `${n.key.name}:${n.pattern ? ce(n.pattern) : `VAR:${n.key.name}`}`,
                )
                .sort()
                .join(",")}}`
            : t.kind === "ConstructorPattern"
              ? `${t.constructorName.name}(${t.args.map((e) => ce(e)).join(",")})`
              : t.kind === "OrPattern"
                ? `OR(${t.patterns.map((e) => ce(e)).join("|")})`
                : "_";
}
function yt(
  t,
  e,
  n,
  i = (() => {
    let r = 0;
    return () => `__match${r++}`;
  })(),
) {
  if (te(e)) {
    let a = Te(t, e);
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
    else if (te(a.pattern))
      if (a.pattern.kind === "RecordPattern") {
        let p = Te(t, a.pattern);
        p.length > 0
          ? r.push(`${a.key.name}: { ${p.join(", ")} }`)
          : o && r.push(`${a.key.name}: _${a.key.name}`);
      } else if (a.pattern.kind === "ArrayPattern") {
        let p = t.emitBindingTarget(a.pattern);
        p && p !== "[]"
          ? r.push(`${a.key.name}: ${p}`)
          : o && r.push(`${a.key.name}: _${a.key.name}`);
      } else o && r.push(`${a.key.name}: _${a.key.name}`);
    else if (W(a.pattern).length > 0) {
      let p = i();
      (r.push(`${a.key.name}: ${p}`),
        s.push(...H(t, a.pattern, p, { nextTemp: i })));
    } else o && r.push(`${a.key.name}: _${a.key.name}`);
  return r.length > 0 ? [`const { ${r.join(", ")} } = ${n};`, ...s] : s;
}
function H(t, e, n, i) {
  let r = 0,
    s = i?.nextTemp ?? (() => `__match${r++}`),
    o = W(e);
  if (o.length === 0) return [];
  if (e.kind === "VariablePattern") return [`const ${e.name.name} = ${n};`];
  if (e.kind === "RestPattern") return H(t, e.argument, n, { nextTemp: s });
  if (e.kind === "RecordPattern") return yt(t, e, n, s);
  if (e.kind === "ArrayPattern") {
    let a = [];
    for (let p = 0; p < e.elements.length; p++) {
      let d = e.elements[p],
        c = `${n}[${p}]`;
      if (d.kind === "RestPattern") {
        if (d.argument.kind === "VariablePattern")
          a.push(`const ${d.argument.name.name} = ${n}.slice(${p});`);
        else if (W(d.argument).length > 0) {
          let u = s();
          (a.push(`const ${u} = ${n}.slice(${p});`),
            a.push(...H(t, d.argument, u, { nextTemp: s })));
        }
      } else W(d).length > 0 && a.push(...H(t, d, c, { nextTemp: s }));
    }
    return a;
  }
  if (e.kind === "OrPattern") {
    let a = e.patterns[0];
    if (!a) return [];
    let p = ce(a);
    if (e.patterns.every((l) => ce(l) === p))
      return H(t, a, n, { ...i, nextTemp: s });
    let c = Array.from(new Set(o)),
      u = e.patterns.map((l) => {
        let m = s(),
          h = [...H(t, l, m, { nextTemp: s }), `return { ${c.join(", ")} };`];
        return `.with(${pe(t, l)}, (${m}) => {
      ${h.join(`
      `)}
    })`;
      }).join(`
    `);
    return [
      `const { ${c.join(", ")} } = match(${n})
    ${u}
    .otherwise(() => ({}));`,
    ];
  }
  if (e.kind === "ConstructorPattern") {
    if (Hi.has(e.constructorName.name))
      return [`const { ${o.join(", ")} } = ${n};`];
    if (e.constructorName.name === "Some" && e.args.length === 1) {
      let u = e.args[0],
        l = "";
      if (
        u.kind === "RecordPattern" &&
        n === "$matched" &&
        q(u, i?.payloadFields)
      )
        return [gt(t, u, i?.payloadFields, i?.isOptionalScrutinee)].filter(
          Boolean,
        );
      if (u.kind === "VariablePattern")
        return [`const { value: ${u.name.name} } = ${n}${l};`];
      if ((u.kind === "RecordPattern" || u.kind === "ArrayPattern") && te(u)) {
        let f = t.emitBindingTarget(u);
        if (f && f !== "[]" && f !== "{}" && f !== "_")
          return [`const { value: ${f} } = ${n}${l};`];
      }
      let m = s();
      return [
        `const { value: ${m} } = ${n}${l};`,
        ...H(t, u, m, { nextTemp: s }),
      ];
    }
    let a = t.getVariantFields?.(e.constructorName.name);
    if (a && a.length === e.args.length) {
      let u = [],
        l = [];
      for (let m = 0; m < a.length; m++) {
        let f = e.args[m];
        if (W(f).length !== 0)
          if (f.kind === "VariablePattern") u.push(`${a[m]}: ${f.name.name}`);
          else if (f.kind === "RecordPattern" && te(f)) {
            let h = Te(t, f);
            h.length > 0 && u.push(`${a[m]}: { ${h.join(", ")} }`);
          } else if (f.kind === "ArrayPattern" && te(f)) {
            let h = t.emitBindingTarget(f);
            h && h !== "[]" && u.push(`${a[m]}: ${h}`);
          } else {
            let h = s();
            (u.push(`${a[m]}: ${h}`), l.push(...H(t, f, h, { nextTemp: s })));
          }
      }
      return u.length > 0 ? [`const { ${u.join(", ")} } = ${n};`, ...l] : l;
    }
    let p = s(),
      d = [],
      c = [];
    for (let u of e.args)
      if (W(u).length === 0) d.push("");
      else if (u.kind === "VariablePattern") d.push(u.name.name);
      else {
        let l = s();
        (d.push(l), c.push(...H(t, u, l, { nextTemp: s })));
      }
    return [
      `const { _tag: _, ...${p} } = ${n};`,
      `const [${d.join(", ")}] = Object.values(${p});`,
      ...c,
    ];
  }
  return [];
}
var yn = new Set([
    "Error",
    "TypeError",
    "RangeError",
    "SyntaxError",
    "ReferenceError",
    "URIError",
    "EvalError",
  ]),
  Et = class {
    constructor(e) {
      this.context = e;
    }
    context;
    emitMatchExpression(e, n, i, r) {
      if (e.isCatch) return this.emitCatchExpression(e);
      if (!e.scrutinee && !e.isPipeline)
        return this.emitIfElseMatch(e.arms, (v) => zi(this.context, v.pattern));
      let s = e.scrutinee?.kind === "Identifier" ? e.scrutinee.name : void 0;
      if (
        !!e.scrutinee &&
        !e.isPipeline &&
        e.arms.some((v) => !!v.guard) &&
        e.arms.every(
          (v) =>
            v.pattern.kind === "WildcardPattern" ||
            (s !== void 0 &&
              v.pattern.kind === "VariablePattern" &&
              v.pattern.name.name === s),
        )
      )
        return this.emitIfElseMatch(e.arms, (v) =>
          v.guard ? this.context.emitExpression(v.guard) : "true",
        );
      let a =
        e.scrutinee && !e.isPipeline
          ? this.context.getTypeNodeForExpression?.(e.scrutinee)
          : n;
      if (
        ((v) => {
          if (v?.kind === "EffectTypeNode") return "Effect";
          if (v?.kind === "TypeReferenceNode") return v.name.name;
          if (v?.kind === "QualifiedTypeReferenceNode")
            return v.parts[v.parts.length - 1]?.name;
        })(a) === "Effect" ||
        r === "Effect"
      )
        return this.emitEffectMatch(e);
      if (a?.kind === "TypeReferenceNode" && a.name.name === "JSNullish")
        return this.emitJSNullishMatch(e.scrutinee, e.arms);
      let d = e.arms.some((v) => {
          let P = v.pattern;
          return (
            P.kind === "ConstructorPattern" &&
            P.constructorName.name === "Failure" &&
            P.args.some(
              (L) =>
                L.kind === "ConstructorPattern" &&
                (L.constructorName.name === "Null" ||
                  L.constructorName.name === "Undefined"),
            )
          );
        }),
        c =
          a?.kind === "TypeReferenceNode" &&
          (a.name.name === "Result" ||
            (this.context.isTaggedUnionVariant?.(a.name.name, "Failure") ??
              !1));
      if (d && !c)
        throw new w(
          "Failure(Null) and Failure(Undefined) require a statically known JSNullish<T> scrutinee; add a JSNullish annotation before matching",
          e.span,
        );
      if (a?.kind === "TypeReferenceNode" && a.name.name === "JSOptional")
        return this.emitJSOptionalMatch(e.scrutinee, e.arms);
      this.context.requireTsPattern();
      let u = !!e.isPipeline,
        l = u
          ? `(($v) => ${this.context.emitTaggedMatch?.(void 0, e.arms, n, i) ?? "match($v)"}`
          : (this.context.emitTaggedMatch?.(e.scrutinee, e.arms) ??
            `match(${this.context.emitExpression(e.scrutinee)})`),
        m = e.scrutinee ? this.context.recordField(e.scrutinee) : void 0,
        f = m?.optional ? m.fields : void 0,
        h = e.scrutinee ? this.context.isOptionalValue(e.scrutinee) : !1,
        y = e.arms.some((v) => v.pattern.kind === "WildcardPattern"),
        g = e.arms[e.arms.length - 1],
        E = (v) =>
          v.kind === "LiteralPattern" && v.literal.kind === "BooleanLiteral",
        R = !!(g && !g.guard && E(g.pattern)),
        A = R && g && E(g.pattern) ? !g.pattern.literal.value : void 0,
        S =
          A !== void 0 &&
          e.arms
            .slice(0, -1)
            .some(
              (v) => !v.guard && E(v.pattern) && v.pattern.literal.value === A,
            ),
        $ = !y && R && S;
      for (let v = 0; v < e.arms.length; v++) {
        let P = e.arms[v],
          L = v === e.arms.length - 1,
          z,
          b;
        if (f) {
          let T = P.pattern;
          if (
            T.kind === "ConstructorPattern" &&
            T.constructorName.name === "Some" &&
            T.args.length === 1 &&
            T.args[0].kind === "VariablePattern"
          )
            z = T.args[0].name.name;
          else if (
            T.kind === "ConstructorPattern" &&
            T.constructorName.name === "Some" &&
            T.args.length === 1 &&
            T.args[0].kind === "RecordPattern"
          )
            b = T.args[0];
          else if (!(
            T.kind === "ConstructorPattern" &&
            T.constructorName.name === "Some" &&
            T.args.length === 1
          )) {
            if (!(
              T.kind === "WildcardPattern" ||
              (T.kind === "ConstructorPattern" &&
                T.constructorName.name === "None" &&
                T.args.length === 0)
            ))
              throw new w(
                "Match an optional record with Some(name), Some({...}), None, or _",
                T.span,
              );
          }
        }
        let k;
        if (e.scrutinee && this.context.getTypeNodeForExpression) {
          let T = this.context.getTypeNodeForExpression(e.scrutinee);
          T?.kind === "TypeReferenceNode" &&
          T.name.name === "Option" &&
          T.typeArgs?.length === 1
            ? (k = T.typeArgs[0])
            : (k = T);
        }
        z && f
          ? this.context.enterOptionalPayload(z, f, P, k)
          : b && f && this.context.enterOptionalRecordPattern?.(b, f, P, k);
        try {
          if ((P.pattern.kind === "WildcardPattern" && !P.guard) || ($ && L)) {
            let T = this.emitArmHandler(P.body, P.pattern, e.scrutinee, f);
            l += `
  .otherwise(${T})`;
          } else {
            let T = pe(this.context, P.pattern),
              I = this.emitArmHandler(P.body, P.pattern, e.scrutinee, f);
            if (P.guard) {
              let C;
              if (P.pattern.kind === "RecordPattern") {
                let D =
                    e.scrutinee?.kind === "Identifier"
                      ? e.scrutinee.name
                      : void 0,
                  _ = yt(this.context, P.pattern, "$matched");
                _.length > 0
                  ? (C = `($matched) => {
    ${[
      ...(D ? [`const ${D} = $matched;`] : []),
      ..._,
      `return ${O(this.context.emitExpression(P.guard), 4)};`,
    ].join(`
    `)}
  }`)
                  : D
                    ? (C = `(${D}) => ${this.context.emitExpression(P.guard)}`)
                    : (C = `($matched) => ${this.context.emitExpression(P.guard)}`);
              } else if (
                P.pattern.kind === "OrPattern" &&
                P.pattern.patterns.every((D) => D.kind === "RecordPattern")
              ) {
                let D =
                    e.scrutinee?.kind === "Identifier"
                      ? e.scrutinee.name
                      : void 0,
                  _ = H(this.context, P.pattern, "$matched");
                _.length > 0
                  ? (C = `($matched) => {
    ${[
      ...(D ? [`const ${D} = $matched;`] : []),
      ..._,
      `return ${O(this.context.emitExpression(P.guard), 4)};`,
    ].join(`
    `)}
  }`)
                  : D
                    ? (C = `(${D}) => ${this.context.emitExpression(P.guard)}`)
                    : (C = `($matched) => ${this.context.emitExpression(P.guard)}`);
              } else {
                let D = W(P.pattern);
                if (D.length > 0) {
                  let _ =
                      P.pattern.kind === "ConstructorPattern" &&
                      P.pattern.constructorName.name === "Some" &&
                      P.pattern.args.length === 1 &&
                      (P.pattern.args[0].kind === "VariablePattern" ||
                        (P.pattern.args[0].kind === "ArrayPattern" &&
                          te(P.pattern.args[0]))),
                    U =
                      P.pattern.kind === "ConstructorPattern" &&
                      P.pattern.constructorName.name === "Some" &&
                      P.pattern.args.length === 1 &&
                      P.pattern.args[0].kind === "RecordPattern" &&
                      (te(P.pattern.args[0]) || q(P.pattern.args[0], f)),
                    G =
                      e.scrutinee?.kind === "Identifier" &&
                      this.context.isOptionalParameter(e.scrutinee.name),
                    J;
                  (U
                    ? (J = gt(this.context, P.pattern.args[0], f, G || h))
                    : P.pattern.kind === "VariablePattern"
                      ? (J = `const ${D[0]} = $matched;`)
                      : _
                        ? (J = `const { value: ${this.context.emitBindingTarget(P.pattern.args[0])} } = $matched;`)
                        : P.pattern.kind === "ConstructorPattern" &&
                            yn.has(P.pattern.constructorName.name)
                          ? (J = `const { ${D.join(", ")} } = $matched;`)
                          : (J = H(this.context, P.pattern, "$matched", {
                              isOptionalScrutinee: G || h,
                              payloadFields: f,
                            }).join(`
    `)),
                    (C = `($matched) => {
    ${J}
    return ${O(this.context.emitExpression(P.guard), 4)};
  }`));
                } else C = `() => ${this.context.emitExpression(P.guard)}`;
              }
              l += `
  .with(${T}, ${C}, ${O(I, 2)})`;
            } else
              l += `
  .with(${T}, ${O(I, 2)})`;
          }
        } finally {
          z && f
            ? this.context.leaveOptionalPayload()
            : b && f && this.context.leaveOptionalRecordPattern?.();
        }
      }
      return (
        !y &&
          !$ &&
          (l += `
  .exhaustive()`),
        u && (l += ")"),
        l
      );
    }
    emitEffectMatch(e) {
      if (e.tailrecPosition === "recursive")
        throw new w(
          "Invalid tailrec declaration: An Effect match runs its callbacks after the function returns. Use synchronous matching for recursion.",
          e.span,
        );
      let n = new Map();
      for (let s of e.arms) {
        let o = s.pattern;
        if (
          s.guard ||
          o.kind !== "ConstructorPattern" ||
          (o.constructorName.name !== "Failure" &&
            o.constructorName.name !== "Success") ||
          o.args.length > 1 ||
          (o.args.length === 1 &&
            o.args[0].kind !== "VariablePattern" &&
            o.args[0].kind !== "WildcardPattern") ||
          n.has(o.constructorName.name)
        )
          throw new w(
            "Effect match requires one Failure(error) and one Success(value) arm; each binding may be omitted or written as '_' and guards are not supported",
            s.span,
          );
        n.set(o.constructorName.name, s);
      }
      if (n.size !== 2)
        throw new w(
          "Effect match requires one Failure(error) and one Success(value) arm",
          e.span,
        );
      this.context.addEffectImport?.("Effect");
      let i = (s, o) => {
          let a = n.get(s),
            d = a.pattern.args[0],
            c = d?.kind === "VariablePattern" ? d.name.name : "",
            u = this.context.emitFunctionBody(a.body);
          return `${o}: (${c}) => {
${u}
}`;
        },
        r = `{
${i("Failure", "onFailure")},
${i("Success", "onSuccess")}
}`;
      return e.isPipeline || !e.scrutinee
        ? `(__effectInput) => Effect.match(__effectInput, ${r})`
        : `Effect.match(${this.context.emitExpression(e.scrutinee)}, ${r})`;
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
        !yn.has(n.constructorName.name)
      ) {
        let a =
          n.constructorName.name === "Some" && n.args.length === 1
            ? ["value"]
            : this.context.getVariantFields?.(n.constructorName.name);
        if (a?.length === n.args.length) {
          let d = `({ ${n.args.flatMap((c, u) => (c.kind === "VariablePattern" ? [`${a[u]}: ${c.name.name}`] : [])).join(", ")} })`;
          return e.kind === "BlockStatement"
            ? `${d} => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
            : `${d} => ${this.context.emitArrowExpression(e)}`;
        }
      }
      if (n?.kind === "RecordPattern") {
        let a = i?.kind === "Identifier" ? i.name : void 0,
          p = yt(this.context, n, "$matched");
        if (p.length > 0) {
          let d = [];
          return (
            a && d.push(`const ${a} = $matched;`),
            d.push(...p),
            e.kind === "BlockStatement"
              ? `($matched) => {
    ${d.join(`
    `)}
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
              : `($matched) => {
    ${d.join(`
    `)}
    return ${O(this.context.emitExpression(e), 4)};
  }`
          );
        }
        return a
          ? e.kind === "BlockStatement"
            ? `(${a}) => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
            : `(${a}) => ${this.context.emitArrowExpression(e)}`
          : e.kind === "BlockStatement"
            ? `($matched) => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
            : `($matched) => ${this.context.emitArrowExpression(e)}`;
      }
      if (n?.kind === "ArrayPattern") {
        let a = i?.kind === "Identifier" ? i.name : void 0,
          p = W(n);
        if (
          p.length > 0 &&
          new Set(p).size === p.length &&
          (!a || !p.includes(a)) &&
          n.elements.every(
            (c) => c.kind === "VariablePattern" || c.kind === "WildcardPattern",
          )
        ) {
          let u = `({ ${n.elements.flatMap((l, m) => (l.kind === "VariablePattern" ? [`${m}: ${l.name.name}`] : [])).join(", ")} }${a ? `, ${a}` : ""})`;
          return e.kind === "BlockStatement"
            ? `${u} => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
            : `${u} => ${this.context.emitArrowExpression(e)}`;
        }
        let d = [];
        return (
          a && d.push(`const ${a} = $matched;`),
          d.push(...H(this.context, n, "$matched")),
          d.length > 0
            ? e.kind === "BlockStatement"
              ? `($matched) => {
    ${d.join(`
    `)}
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
              : `($matched) => {
    ${d.join(`
    `)}
    return ${O(this.context.emitExpression(e), 4)};
  }`
            : e.kind === "BlockStatement"
              ? `() => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
              : `() => ${this.context.emitArrowExpression(e)}`
        );
      }
      if (
        n?.kind === "OrPattern" &&
        n.patterns.every((a) => a.kind === "RecordPattern")
      ) {
        let a = i?.kind === "Identifier" ? i.name : void 0,
          p = n.patterns[0];
        if (p?.kind === "RecordPattern") {
          let c = ce(p),
            u = W(p);
          if (
            u.length > 0 &&
            new Set(u).size === u.length &&
            (!a || !u.includes(a)) &&
            n.patterns.every(
              (m) =>
                m.kind === "RecordPattern" &&
                ce(m) === c &&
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
            let f = `({ ${Te(this.context, p).join(", ")} }${a ? `, ${a}` : ""})`;
            return e.kind === "BlockStatement"
              ? `${f} => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
              : `${f} => ${this.context.emitArrowExpression(e)}`;
          }
        }
        let d = H(this.context, n, "$matched");
        if (d.length > 0) {
          let c = [];
          return (
            a && c.push(`const ${a} = $matched;`),
            c.push(...d),
            e.kind === "BlockStatement"
              ? `($matched) => {
    ${c.join(`
    `)}
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
              : `($matched) => {
    ${c.join(`
    `)}
    return ${O(this.context.emitExpression(e), 4)};
  }`
          );
        }
        return a
          ? e.kind === "BlockStatement"
            ? `(${a}) => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
            : `(${a}) => ${this.context.emitArrowExpression(e)}`
          : e.kind === "BlockStatement"
            ? `($matched) => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
            : `($matched) => ${this.context.emitArrowExpression(e)}`;
      }
      let s = n ? W(n) : [],
        o = i ? this.context.isOptionalValue(i) : !1;
      if (n?.kind === "ConstructorPattern" && yn.has(n.constructorName.name)) {
        if (s.length > 0) {
          let a = `const { ${s.join(", ")} } = $matched;`;
          return e.kind === "BlockStatement"
            ? `($matched) => {
    ${a}
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
            : `($matched) => {
    ${a}
    return ${O(this.context.emitExpression(e), 4)};
  }`;
        }
        return e.kind === "BlockStatement"
          ? `() => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
          : `() => ${this.context.emitArrowExpression(e)}`;
      }
      if (
        n?.kind === "ConstructorPattern" &&
        n.constructorName.name === "Some" &&
        n.args.length === 1
      ) {
        let a = n.args[0];
        if (a.kind === "RecordPattern" && (te(a) || q(a, r))) {
          if (!q(a, r)) {
            let d = Te(this.context, a);
            if (d.length) {
              let c = `({ value: { ${d.join(", ")} } })`;
              return e.kind === "BlockStatement"
                ? `${c} => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
                : `${c} => ${this.context.emitArrowExpression(e)}`;
            }
          }
          let p = gt(this.context, a, r, o);
          return p
            ? e.kind === "BlockStatement"
              ? `($matched) => {
    ${p}
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
              : `($matched) => {
    ${p}
    return ${O(this.context.emitExpression(e), 4)};
  }`
            : e.kind === "BlockStatement"
              ? `() => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
              : `() => ${this.context.emitArrowExpression(e)}`;
        }
        if (a.kind === "LiteralPattern")
          return e.kind === "BlockStatement"
            ? `() => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
            : `() => ${this.context.emitArrowExpression(e)}`;
        if (a.kind === "ArrayPattern" && te(a)) {
          let p = this.context.emitBindingTarget(a);
          if (p && p !== "[]" && p !== "{}") {
            let d = `({ value: ${p} })`;
            return e.kind === "BlockStatement"
              ? `${d} => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
              : `${d} => ${this.context.emitArrowExpression(e)}`;
          }
        } else if (s.length > 0) {
          let p = H(this.context, n, "$matched", {
            isOptionalScrutinee: o,
            payloadFields: r,
          }).join(`
    `);
          return e.kind === "BlockStatement"
            ? `($matched) => {
    ${p}
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
            : `($matched) => {
    ${p}
    return ${O(this.context.emitExpression(e), 4)};
  }`;
        }
        return e.kind === "BlockStatement"
          ? `() => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
          : `() => ${this.context.emitArrowExpression(e)}`;
      }
      if (s.length > 0 && n) {
        let a =
          n.kind === "VariablePattern"
            ? `const { ${s[0]} } = $matched;`
            : H(this.context, n, "$matched", {
                isOptionalScrutinee: o,
                payloadFields: r,
              }).join(`
    `);
        return e.kind === "BlockStatement"
          ? `($matched) => {
    ${a}
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
          : `($matched) => {
    ${a}
    return ${O(this.context.emitExpression(e), 4)};
  }`;
      }
      return e.kind === "BlockStatement"
        ? `() => {
  ${O(this.context.emitFunctionBody(e), 2)}
  }`
        : `() => ${this.context.emitArrowExpression(e)}`;
    }
    emitIfElseMatch(e, n) {
      if (!e.some((o) => o.body.kind === "BlockStatement")) {
        let o = "";
        for (let a = 0; a < e.length; a++) {
          let p = e[a],
            d =
              (p.pattern.kind === "WildcardPattern" ||
                p.pattern.kind === "VariablePattern") &&
              !p.guard,
            c = this.context.emitExpression(p.body);
          if (d) {
            o += c;
            break;
          }
          if (a === e.length - 1) {
            o += `${n(p)} ? ${c} : (() => { throw new Error("Non-exhaustive match"); })()`;
            break;
          }
          o += `${n(p)} ? ${c} : `;
        }
        return `(${o})`;
      }
      let r = [],
        s = !1;
      for (let o = 0; o < e.length; o++) {
        let a = e[o],
          p =
            (a.pattern.kind === "WildcardPattern" ||
              a.pattern.kind === "VariablePattern") &&
            !a.guard,
          d =
            a.body.kind === "BlockStatement"
              ? this.context.emitFunctionBody(a.body)
              : `  return ${this.context.emitExpression(a.body)};`;
        if (o === 0) {
          if (p) {
            ((s = !0), r.push(d));
            break;
          }
          r.push(`if (${n(a)}) {
${d}
}`);
        } else if (p) {
          ((s = !0),
            r.push(`else {
${d}
}`));
          break;
        } else
          r.push(`else if (${n(a)}) {
${d}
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
          if (s.kind === "OrPattern") return s.patterns.flatMap((d) => n(d, o));
          if (s.kind !== "ConstructorPattern")
            throw new Error("Invalid catch arm");
          let a = s.args[0],
            p = a?.kind === "VariablePattern" ? a.name.name : "";
          return [
            `${JSON.stringify(s.constructorName.name)}: (${p}) => {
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
        throw new w(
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
        p = !1,
        d = !1,
        c = !1;
      for (let l of n) {
        let m = l.pattern,
          f,
          h,
          y;
        if (m.kind === "WildcardPattern" || m.kind === "VariablePattern")
          ((f = "true"),
            (y = "all"),
            m.kind === "VariablePattern" && (h = m.name.name));
        else if (
          m.kind === "ConstructorPattern" &&
          m.constructorName.name === "Success"
        ) {
          let S = m.args[0];
          if (
            m.args.length !== 1 ||
            (S.kind !== "VariablePattern" && S.kind !== "WildcardPattern")
          )
            throw new w(
              "JSNullish Success expects one variable or '_' pattern",
              m.span,
            );
          ((f = `(${i} !== null && ${i} !== undefined)`),
            (y = "success"),
            S.kind === "VariablePattern" && (h = S.name.name));
        } else if (
          m.kind === "ConstructorPattern" &&
          m.constructorName.name === "Failure"
        ) {
          let S = m.args[0];
          if (m.args.length !== 1)
            throw new w(
              "JSNullish Failure expects Null, Undefined, a variable, or '_'",
              m.span,
            );
          if (
            S.kind === "ConstructorPattern" &&
            S.args.length === 0 &&
            S.constructorName.name === "Null"
          )
            ((f = `(${i} === null)`), (y = "null"));
          else if (
            S.kind === "ConstructorPattern" &&
            S.args.length === 0 &&
            S.constructorName.name === "Undefined"
          )
            ((f = `(${i} === undefined)`), (y = "undefined"));
          else if (S.kind === "VariablePattern" || S.kind === "WildcardPattern")
            ((f = `(${i} === null || ${i} === undefined)`),
              (y = "failure"),
              S.kind === "VariablePattern" && (h = S.name.name));
          else
            throw new w(
              "JSNullish Failure expects Null, Undefined, a variable, or '_'",
              m.span,
            );
        } else
          throw new w(
            "Match JSNullish using Success(value), Failure(Null), Failure(Undefined), or '_'",
            m.span,
          );
        if (l.guard) {
          let S = this.context.emitExpression(l.guard),
            $ = h
              ? `(() => {
  const ${h} = ${i};
  return (${S});
})()`
              : `(${S})`;
          f = f === "true" ? $ : `${f} && ${$}`;
        } else
          ((o ||= y === "success" || y === "all"),
            (a ||= y === "null" || y === "failure" || y === "all"),
            (p ||= y === "undefined" || y === "failure" || y === "all"),
            (d ||= y === "all"));
        let g = this.context.emitFunctionBody(l.body),
          E = !l.guard && o && a && p,
          R = E && y === "failure" ? `${i} as null | undefined` : i,
          A = h
            ? `  const ${h} = ${R};
`
            : "";
        if ((y === "all" || E) && !l.guard) {
          (s.push(`${s.length ? "else " : ""}{
${A}${g}
}`),
            (c = !0));
          break;
        }
        s.push(`${s.length ? "else " : ""}if (${f}) {
${A}${g}
}`);
      }
      c ||
        d ||
        (o && a && p
          ? s.push(`else {
  const __exhaustive: never = ${i};
  return __exhaustive;
}`)
          : s.push(`else {
  const __nonExhaustive: never = ${i};
  void __nonExhaustive;
  throw new Error("Non-exhaustive JSNullish match");
}`));
      let u = r
        ? `  ${r}
  ${s.join(" ")}`
        : `  ${s.join(" ")}`;
      return e
        ? `(() => {
${u}
})()`
        : `(${i}) => {
${u}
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
        p = n.some(
          (l) =>
            l.pattern.kind === "ConstructorPattern" &&
            l.pattern.constructorName.name === "None" &&
            !l.guard &&
            ((l.pattern.args?.[0]?.kind === "VariablePattern" &&
              l.pattern.args[0].name.name === "null") ||
              (l.pattern.args?.[0]?.kind === "ConstructorPattern" &&
                l.pattern.args[0].constructorName.name === "Null")),
        ),
        d = n.some(
          (l) =>
            l.pattern.kind === "ConstructorPattern" &&
            l.pattern.constructorName.name === "None" &&
            !l.guard &&
            ((l.pattern.args?.[0]?.kind === "VariablePattern" &&
              l.pattern.args[0].name.name === "undefined") ||
              (l.pattern.args?.[0]?.kind === "ConstructorPattern" &&
                l.pattern.args[0].constructorName.name === "Undefined")),
        ),
        c = s || (o && (a || (p && d))),
        u = [];
      for (let l = 0; l < n.length; l++) {
        let m = n[l],
          f = m.pattern,
          h =
            (f.kind === "WildcardPattern" || f.kind === "VariablePattern") &&
            !m.guard,
          y = [],
          g = "true";
        if (f.kind === "ConstructorPattern") {
          if (f.constructorName.name === "Some")
            ((g = `(${i} !== null && ${i} !== undefined)`),
              f.args.length === 1 &&
                f.args[0].kind === "VariablePattern" &&
                y.push(`const ${f.args[0].name.name} = ${i};`));
          else if (f.constructorName.name === "None") {
            let S = f.args[0];
            (S?.kind === "VariablePattern" && S.name.name === "undefined") ||
            (S?.kind === "ConstructorPattern" &&
              S.constructorName.name === "Undefined")
              ? (g = `(${i} === undefined)`)
              : (S?.kind === "VariablePattern" && S.name.name === "null") ||
                  (S?.kind === "ConstructorPattern" &&
                    S.constructorName.name === "Null")
                ? (g = `(${i} === null)`)
                : (g = `(${i} === null || ${i} === undefined)`);
          }
        } else
          f.kind === "VariablePattern" &&
            y.push(`const ${f.name.name} = ${i};`);
        if (m.guard) {
          let S = this.context.emitExpression(m.guard),
            $ = y.length
              ? `(() => { ${y.join(" ")} return (${S}); })()`
              : `(${S})`;
          g = g === "true" ? $ : `(${g} && ${$})`;
        }
        let E =
            m.body.kind === "BlockStatement"
              ? this.context.emitFunctionBody(m.body)
              : `  return ${this.context.emitExpression(m.body)};`,
          R =
            y.length > 0
              ? `  ${y.join(`
  `)}
${E}`
              : E,
          A = l === n.length - 1;
        if (l === 0) {
          if (h) {
            u.push(R);
            break;
          }
          u.push(`if (${g}) {
${R}
}`);
        } else if (h || (A && !m.guard && f.kind !== "ConstructorPattern")) {
          u.push(`else {
${R}
}`);
          break;
        } else if (c && A && !m.guard && f.kind === "ConstructorPattern") {
          u.push(`else {
${R}
}`);
          break;
        } else
          u.push(`else if (${g}) {
${R}
}`);
      }
      return (
        c ||
          u.push(`else {
  const __nonExhaustive: never = ${i};
  return __nonExhaustive;
}`),
        `(() => {
  ${r}${u.join(" ")}
})()`
      );
    }
  };
var kt = {
    Cookies: "effect/http",
    Headers: "effect/http",
    HttpClient: "effect/http",
    HttpClientRequest: "effect/http",
    HttpClientResponse: "effect/http",
    HttpServerResponse: "effect/http",
    UrlParams: "effect/http",
  },
  M = (...t) => t,
  Se = {
    Array: M(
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
    Option: M(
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
    Result: M(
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
    Chunk: M(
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
    Effect: M(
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
    Schedule: M(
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
    Layer: M(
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
    Stream: M(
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
    Schema: M(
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
    String: M(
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
    Record: M(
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
    HashMap: M(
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
    HashSet: M(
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
    DateTime: M(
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
    Config: M(
      "map",
      "flatMap",
      "mapEffect",
      "orElse",
      "withDefault",
      "option",
      "nested",
    ),
    Cause: M(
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
    Exit: M(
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
    Redacted: M("value", "wipeUnsafe"),
    Deferred: M(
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
    Queue: M(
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
    PubSub: M(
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
    Fiber: M(
      "awaitAll",
      "join",
      "joinAll",
      "interrupt",
      "interruptAs",
      "runIn",
      "await",
    ),
    HttpClient: M(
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
    HttpClientRequest: M(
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
    HttpClientResponse: M(
      "toWeb",
      "schemaJson",
      "schemaNoBody",
      "matchStatus",
      "filterStatus",
      "filterStatusOk",
    ),
    HttpServerResponse: M(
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
    Headers: M(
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
    Cookies: M(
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
    UrlParams: M(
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
function En(t) {
  return Object.keys(Se).filter((e) => Se[e].includes(t));
}
var Tt = new Set([
    ...Object.keys(Se),
    "Context",
    "Data",
    "Duration",
    "Equal",
    "Number",
    "pipe",
  ]),
  kn = new Map([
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
  Tn = new Map([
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
  Sn = new Set(["Date"]),
  Ki = new Set(["Number", "String", "Boolean", "Array"]);
var Ha = new Set([...Se.String, "lines"]),
  $n = new Set([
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
  de = {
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
  bn = new Set(["seconds", "millis", "minutes", "hours", "days"]),
  Qe = new Set(["pick", "omit"]),
  Me = new Set([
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
  _e = new Set(["clamp", "round", "inRange"]),
  Ye = new Set(["sum", "mean", "median"]),
  $t = new Set(["debounce", "throttle"]),
  Zi = new Set([..._e, ...$t]),
  Pe = new Set([...Me, ..._e, ...Ye, ...$t]);
function Nn(t, e) {
  return t === "lines"
    ? "linesIterator"
    : t === "decode"
      ? "decodeUnknown"
      : (e === "Number" || e === "DateTime") && t in de
        ? de[t]
        : t;
}
function us(t) {
  if (t.kind === "Identifier") return t.name;
  if (t.kind === "CallExpression" && t.callee.kind === "Identifier")
    return t.callee.name;
}
var Qi = [
  "Array",
  "Effect",
  "Option",
  "Result",
  "Stream",
  "Layer",
  "Chunk",
  "Schedule",
  "Record",
  "HashMap",
  "HashSet",
  "Config",
  "Cause",
  "Exit",
];
function ls(t, e) {
  let i = [
    ...Qi.filter((r) => e.includes(r)),
    ...e.filter((r) => !Qi.includes(r)),
  ]
    .slice(0, 3)
    .map((r) => `${r}.${t}(...)`);
  return i.length <= 1
    ? i.join("")
    : i.length === 2
      ? `${i[0]} or ${i[1]}`
      : `${i[0]}, ${i[1]}, or ${i[2]}`;
}
function fs(t, e, n = {}) {
  let i = (n.matched ?? []).filter((s) => e.includes(s));
  if (i.length > 0) {
    let s = n.receiverType
        ? `the receiver type ${n.receiverType} matches ${i.join(" or ")}`
        : `the receiver matches ${i.join(" or ")}`,
      o =
        n.nullable && i.includes("Option")
          ? " (or lift nullable JS values with fromNullishOr(...) first)"
          : "",
      a = i.map((p) => `${p}.${t}(...)`).join(" or ");
    return `${t} is ambiguous for this pipeline; ${s}. Write ${a} explicitly or narrow the receiver${o}.`;
  }
  let r = n.receiverType
    ? `the receiver type ${n.receiverType} does not match a unique companion`
    : "the receiver type does not prove a companion";
  return `${t} is ambiguous for this pipeline; ${r}. Type or decode the receiver, or write a qualified stage such as ${ls(t, e)}.`;
}
var ie = class extends Error {
  constructor(n, i) {
    super(n);
    this.span = i;
    this.name = "PipelineResolutionError";
  }
  span;
};
function Rn(t, e) {
  return Me.has(t)
    ? e === "String"
    : _e.has(t)
      ? e === "Number"
      : Ye.has(t)
        ? e === "Array"
        : $t.has(t)
          ? e === "Function"
          : !1;
}
function Yi(t) {
  return (
    t in Se ||
    t === "Number" ||
    t === "Duration" ||
    t === "Struct" ||
    t === "DateTime" ||
    t === "Boolean"
  );
}
var St = class {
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
      if (Zi.has(n) && !this.hasPlaceholder(e))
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
          if (s === "ReadonlyArray") return "Array";
          if (Yi(s)) return s;
        }
      }
      if (r && r.init !== e) return this.inferPipelineCompanion(r.init);
    }
    let i = e.kind === "CallExpression" ? e.callee : e;
    if (i.kind === "MemberExpression" && i.object.kind === "UpperIdentifier") {
      let r = i.object.name;
      if (Yi(r)) return r;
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
      throw new ie(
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
        p,
        d,
        c,
        u = [];
      for (let l of a.entries)
        l.kind === "FieldEntry"
          ? l.key.name === "backoff"
            ? (p = l.value)
            : l.key.name === "max" || l.key.name === "times"
              ? (d = l.value)
              : l.key.name === "jitter"
                ? (c = l.value)
                : u.push(l)
          : u.push(l);
      if (p) {
        (this.context.effectImports.add("Effect"),
          this.context.effectImports.add("Schedule"));
        let l = c?.kind === "BooleanLiteral" && c.value === !1,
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
            args: [p],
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
          ...(d
            ? [
                {
                  kind: "FieldEntry",
                  key: { kind: "Identifier", name: "times", span: e.span },
                  value: d,
                  span: e.span,
                },
              ]
            : []),
          ...u,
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
        if (Rn(a, o)) return this.applyEsToolkitStage(e, a);
        let p = this.getCompanionModule(a, o);
        if (p)
          return (
            this.context.effectImports.add(p),
            p === "Schema" &&
              a === "decode" &&
              this.context.requireDecodeUnknown(),
            {
              ...e,
              args:
                p === "Struct" && Qe.has(a)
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
                  name: p,
                  span: e.callee.span,
                },
                property: { ...e.callee, name: Nn(a, p) },
                span: e.callee.span,
              },
            }
          );
      }
      if (
        this.context.isUserBinding(a) &&
        !this.context.bindings.has(a) &&
        Pe.has(a)
      )
        return this.applyEsToolkitStage(e, a);
    }
    if (e.kind === "CallExpression" && e.callee.kind === "MemberExpression") {
      let a = e.callee.object,
        p = e.callee.property;
      if (a.kind === "UpperIdentifier") {
        if (a.name === "Math" && _e.has(p.name))
          return (
            this.context.esToolkitImports.add(p.name),
            e.args.length === 0
              ? p
              : this.hasPlaceholder(e)
                ? { ...e, callee: p }
                : {
                    ...e,
                    callee: p,
                    args: [{ kind: "Placeholder", span: e.span }, ...e.args],
                  }
          );
        if (a.name === "String" && Me.has(p.name))
          return (
            this.context.esToolkitImports.add(p.name),
            e.args.length === 0 ? p : { ...e, callee: p }
          );
        let d = a.name;
        if (this.isCompanionOperation(d, p.name)) {
          if (
            (this.context.effectImports.add(d),
            d === "Schema" && p.name === "decode")
          )
            return (
              this.context.requireDecodeUnknown(),
              {
                ...e,
                callee: {
                  ...e.callee,
                  property: { ...p, name: "decodeUnknown" },
                },
              }
            );
          if (
            d === "Struct" &&
            Qe.has(p.name) &&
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
        if (Rn(a, o)) return this.applyEsToolkitStage(e, a);
        let p = this.getCompanionModule(a, o);
        if (p)
          return (
            this.context.effectImports.add(p),
            {
              kind: "MemberExpression",
              object: { kind: "UpperIdentifier", name: p, span: e.span },
              property: { ...e, name: a === "lines" ? "linesIterator" : a },
              span: e.span,
            }
          );
      }
      if (
        this.context.isUserBinding(a) &&
        !this.context.bindings.has(a) &&
        Pe.has(a)
      )
        return this.applyEsToolkitStage(e, a);
    }
    if (e.kind === "MemberExpression" && e.object.kind === "UpperIdentifier") {
      if (e.object.name === "String" && Me.has(e.property.name))
        return (this.context.esToolkitImports.add(e.property.name), e.property);
      if (
        e.object.name === "Math" &&
        (_e.has(e.property.name) || Ye.has(e.property.name))
      )
        return (this.context.esToolkitImports.add(e.property.name), e.property);
    }
    return e;
  }
  getCompanionModule(e, n) {
    if (Qe.has(e)) return n === "Struct" || n === "Record" ? "Struct" : void 0;
    if (bn.has(e)) return n === "Number" ? "Duration" : void 0;
    if (n && this.isCompanionOperation(n, e)) return n;
    if ($n.has(e) || e in de || Pe.has(e)) return;
    let i = En(e).filter(
      (r) => r !== "Schema" || e === "decode" || n === "Schema",
    );
    if (n && i.includes(n)) return n;
    if (i.length === 1) return i[0];
    i.length > 1;
  }
  isCompanionOperation(e, n) {
    return e === "Number"
      ? $n.has(n)
      : e === "Duration"
        ? bn.has(n)
        : e === "Struct"
          ? Qe.has(n)
          : e === "Boolean" || e === "Function"
            ? !1
            : e === "DateTime" && n in de
              ? !0
              : (Se[e]?.includes(n) ?? !1);
  }
  assertPipelineStageIsNotAmbiguous(e, n) {
    if (this.context.allowAmbiguousPipeline) return;
    let i = us(e);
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
    if (Qe.has(i)) {
      if (r !== "Struct" && r !== "Record")
        throw new ie(
          `${i} requires a proven record or Struct receiver type; write Struct.${i}(...) explicitly or type the receiver.`,
          e.span,
        );
      return;
    }
    if (bn.has(i)) {
      if (r !== "Number")
        throw new ie(
          `${i} requires a proven Number receiver type; write Duration.${i}(...) explicitly or type the receiver.`,
          e.span,
        );
      return;
    }
    if ($n.has(i) || i in de) {
      if (r === "Number" || (r === "DateTime" && i in de)) return;
      if (i in de) {
        let o = Nn(i, "Number"),
          a = Nn(i, "DateTime");
        throw new ie(
          `${i} is ambiguous for this pipeline; write Number.${o}(...) or DateTime.${a}(...)`,
          e.span,
        );
      }
      throw new ie(
        `${i} requires a proven Number receiver type; write Number.${i}(...) explicitly or type the receiver.`,
        e.span,
      );
    }
    if (Pe.has(i)) {
      if (
        Rn(i, r) ||
        (i === "clamp" && r === "DateTime") ||
        ((i === "debounce" || i === "throttle") && r === "Stream")
      )
        return;
      if (i === "clamp")
        throw new ie(
          `${i} is ambiguous for this pipeline; write Math.clamp(...) or DateTime.clamp(...)`,
          e.span,
        );
      if (i === "debounce" || i === "throttle")
        throw new ie(
          `${i} is ambiguous for this pipeline; write Stream.${i}(...) or type the receiver as a function`,
          e.span,
        );
      let o = Me.has(i) ? "String" : Ye.has(i) ? "Array" : "Number";
      throw new ie(
        `${i} requires a proven ${o} receiver type; type the receiver or qualify explicitly.`,
        e.span,
      );
    }
    if (r) return;
    let s = En(i);
    if (s.length > 1) throw new ie(fs(i, s), e.span);
  }
};
function er(t) {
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
function tr(t) {
  let e = [];
  return (
    t.fromNullishOrElse && e.push("fromNullishOrElse"),
    t.fromNullishOr && e.push("fromNullishOr"),
    t.optionTry && e.push("optionTry"),
    t.withDefault && e.push("withDefault"),
    e.sort()
  );
}
var Ue = {
    String: "string",
    Number: "number",
    Boolean: "boolean",
    Void: "void",
    Unknown: "unknown",
    Never: "never",
  },
  ms = new Set([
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
  Ie = new Set([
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
function V(t) {
  return /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(t)
    ? t
    : JSON.stringify(t);
}
function nr(t, e, n = !1) {
  if (!e || e.length === 0) return "";
  let i = e.map((s) =>
      s.constraint
        ? `${s.name.name} extends ${t.emitTypeNode(s.constraint)}`
        : s.name.name,
    ),
    r = n && e.length === 1 && !e[0].constraint;
  return `<${i.join(", ")}${r ? "," : ""}>`;
}
function ir(t, e) {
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
          throw new w(
            `${i.name.name} is a compile-time record contract and has no encoded schema input type. Use the contract type directly or validate data with a separate runtime schema.`,
            e.span,
          );
        return `typeof ${i.name.name}.Encoded`;
      }
      if (n === "HtmlProps")
        return `React.ComponentPropsWithoutRef<${e.typeArgs?.[0] ? t.emitTypeNode(e.typeArgs[0]) : '"div"'}>`;
      if (n === "Any")
        throw new w(
          "The 'Any' type is disabled in FunkScript; use 'Unknown' and decode with Schema, or specify a concrete type",
          e.span,
        );
      if (n === "Unit")
        throw new w(
          "The 'Unit' type has been unified to 'Void' in FunkScript; use 'Void' instead",
          e.span,
        );
      if (n === "Null")
        throw new w(
          "The 'Null' type is disabled in FunkScript; model absence using 'Option<T>' instead",
          e.span,
        );
      if (n === "Undefined")
        throw new w(
          "The 'Undefined' type is disabled in FunkScript; model absence using 'Option<T>' instead",
          e.span,
        );
      if (n === "JSNullish") {
        if (!e.typeArgs || e.typeArgs.length !== 1)
          throw new w("JSNullish requires exactly one type argument", e.span);
        let i = t.emitTypeNode(e.typeArgs[0]);
        return `(${e.typeArgs[0].kind === "FunctionTypeNode" ? `(${i})` : i} | null | undefined)`;
      }
      return n === "JSOptional"
        ? e.typeArgs && e.typeArgs.length === 1
          ? `(${t.emitTypeNode(e.typeArgs[0])} | null | undefined)`
          : "unknown"
        : Ue[n]
          ? Ue[n]
          : (n === "Array" && !t.declaredTypeNames.has(n)
              ? (n = "ReadonlyArray")
              : n === "Map" && !t.declaredTypeNames.has(n)
                ? (n = "ReadonlyMap")
                : n === "Set" && !t.declaredTypeNames.has(n)
                  ? (n = "ReadonlySet")
                  : n === "Record" && !t.declaredTypeNames.has(n)
                    ? (t.isUserBinding(n) || t.addEffectImport("Record"),
                      (n = "Record.ReadonlyRecord"))
                    : ms.has(n) &&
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
      return `{ ${e.fields.map((i) => `readonly ${V(i.name.name)}${i.optional || i.defaultValue ? "?" : ""}: ${t.emitTypeNode(i.typeAnnotation)}`).join("; ")} }`;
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
function ge(t) {
  return t.kind === "PipelineExpression"
    ? [...ge(t.left), ...ge(t.right)]
    : [t];
}
function rr(t) {
  let e = [];
  for (let n of t) {
    let i = sr(n);
    i && e.push(i);
  }
  return e;
}
function sr(t) {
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
function ar(t, e) {
  if (e.kind === "Identifier" || e.kind === "UpperIdentifier") {
    let n = e.name;
    return !t.bindings.has(n) && !t.userImportBindings.has(n)
      ? (t.addEffectImport("Schema"), `Schema.${n}`)
      : n;
  }
  if (e.kind === "CallExpression") {
    let n = e.args.map((i) => ar(t, i)).join(", ");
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
      `pipe(${ge(e)
        .map((i) => ve(t, i))
        .join(", ")})`)
    : t.emitExpression(e);
}
function ve(t, e) {
  let n = sr(e);
  return n !== null
    ? (t.addEffectImport("Schema"), `Schema.brand(${JSON.stringify(n)})`)
    : ar(t, e);
}
function Ze(t, e) {
  return (
    t.addEffectImport("Schema"),
    `(Schema.Unknown as unknown as Schema.Codec<${t.emitTypeNode(e)}>)`
  );
}
function $e(t) {
  if (
    t.kind === "TypeReferenceNode" &&
    t.name.name === "Option" &&
    t.typeArgs?.length === 1
  )
    return t.typeArgs[0];
}
function F(t, e, n = {}) {
  let i = () => n.onUnsupported?.(e) ?? Ze(t, e),
    r = (s) => (n.deferRuntimeReferences ? `Schema.suspend(() => ${s})` : s);
  if (
    e.kind === "QualifiedTypeReferenceNode" ||
    e.kind === "TypeQueryNode" ||
    e.kind === "IndexedAccessTypeNode"
  )
    return i();
  if (e.kind === "ParenthesizedTypeNode") return F(t, e.typeNode, n);
  if ((t.addEffectImport("Schema"), e.kind === "LiteralTypeNode"))
    return `Schema.Literal(${JSON.stringify(e.value)})`;
  if (e.kind === "FunctionTypeNode" || e.kind === "EffectTypeNode") {
    if (n.opaqueUnsupported || n.onUnsupported) return i();
    throw new w(
      "Runtime schema fields cannot validate function or Effect types; use a separate type or an explicit schema",
      e.span,
    );
  }
  if (e.kind === "RecordTypeNode")
    return `Schema.Struct({
${e.fields.map((o) => {
  let a = V(o.name.name),
    p = o.defaultValue ? void 0 : $e(o.typeAnnotation);
  if (p) {
    let c = F(t, p, n);
    return `  ${a}: Schema.OptionFromOptionalNullOr(${c}, { onNoneEncoding: "omit" })`;
  }
  let d = F(t, o.typeAnnotation, n);
  return o.defaultValue
    ? (t.addEffectImport("Effect"),
      `  ${a}: ${d}.pipe(Schema.withDecodingDefaultType(Effect.sync(() => ${t.emitExpression(o.defaultValue)})))`)
    : `  ${a}: ${d}`;
}).join(`,
`)}
})`;
  if (e.kind === "ArrayTypeNode")
    return `Schema.Array(${F(t, e.elementType, n)})`;
  if (e.kind === "UnionTypeNode")
    return `Schema.Union([${e.types.map((s) => F(t, s, n)).join(", ")}])`;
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
    if (Ue[s] || s === "Duration") return `Schema.${s}`;
    if (s === "UUID") return "Schema.UUID";
    if (s === "Int") return "Schema.Int";
    if (s === "Option" && e.typeArgs)
      return `Schema.Option(${F(t, e.typeArgs[0], n)})`;
    if ((s === "JSOptional" || s === "JSNullish") && e.typeArgs?.length === 1)
      return `Schema.NullishOr(${F(t, e.typeArgs[0], n)})`;
    if (s === "JSNullish")
      throw new w("JSNullish requires exactly one type argument", e.span);
    if (s === "Array" && e.typeArgs?.length === 1)
      return `Schema.Array(${F(t, e.typeArgs[0], n)})`;
    if (s === "Record" && e.typeArgs?.length === 2)
      return `Schema.Record(${F(t, e.typeArgs[0], n)}, ${F(t, e.typeArgs[1], n)})`;
    let o =
      t.genericDataSchemas.get(s) ??
      t.options.importedGenericDataSchemas?.get(s);
    if (o !== void 0) {
      if (e.typeArgs?.length !== o)
        throw new w(
          `Generic data schema '${s}' requires ${o} schema argument(s).`,
          e.span,
        );
      let a = `${s}(${e.typeArgs.map((p) => or(t, p, t.options.importedGenericDataSchemas?.has(s) === !0, n.onUnsupported)).join(", ")})`;
      return t.genericDataSchemas.has(s) ? r(a) : a;
    }
    if (t.runtimeSchemaNames.has(s)) return r(s);
    if (t.options.importedSchemas?.has(s))
      return t.options.importedSchemas.get(s);
    if (t.userImportBindings.has(s)) {
      if (e.typeArgs?.length)
        throw new w(
          `Cannot derive a runtime schema for imported generic '${s}' here. Instantiate its schema factory explicitly.`,
          e.span,
        );
      return s;
    }
    if (t.recordContracts.has(s)) {
      let a = t.recordContracts.get(s);
      return F(t, a, n);
    }
    if (e.typeArgs?.length)
      throw new w(
        `Cannot derive a runtime schema for generic '${s}' here. Provide a concrete runtime schema explicitly.`,
        e.span,
      );
    return i();
  }
  return n.onUnsupported ? n.onUnsupported(e) : t.emitTypeNode(e);
}
function or(t, e, n = !1, i) {
  let r = (s, o = n) => or(t, s, o, i);
  if (e.kind === "ParenthesizedTypeNode") return r(e.typeNode);
  if (e.kind === "LiteralTypeNode")
    return `Schema.Literal(${JSON.stringify(e.value)})`;
  if (e.kind === "RecordTypeNode" || e.kind === "UnionTypeNode")
    return F(t, e, { onUnsupported: i });
  if (e.kind === "TypeReferenceNode") {
    let s = e.name.name;
    if (t.activeSchemaParameters?.has(s) && !e.typeArgs?.length) return s;
    if (
      ["String", "Number", "Boolean"].includes(s) &&
      !e.typeArgs?.length &&
      !t.declaredTypeNames.has(s)
    )
      return F(t, e);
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
      return F(t, e, { onUnsupported: i });
  }
  if (i) return i(e);
  throw new w(
    "Generic data schema arguments must name a runtime data schema or supported primitive; compile-time contracts and unknown types cannot validate data.",
    e.span,
  );
}
function bt(t, e) {
  let n = F(t, e.typeAnnotation);
  if (!e.refinement) return n;
  let i = ge(e.refinement).map((r) => ve(t, r));
  return `${n}.pipe(${i.join(", ")})`;
}
var re = (t) => (t.kind === "ParenthesizedTypeNode" ? re(t.typeNode) : t),
  Y = (t) => {
    if (!t) return "unknown";
    switch (t.kind) {
      case "LiteralTypeNode":
        return JSON.stringify(t.value);
      case "ParenthesizedTypeNode":
        return Y(t.typeNode);
      case "TypeReferenceNode": {
        let e = t.typeArgs?.length ? `<${t.typeArgs.map(Y).join(", ")}>` : "";
        return `${t.name.name}${e}`;
      }
      case "QualifiedTypeReferenceNode":
        return `${t.parts.map((e) => e.name).join(".")}${t.typeArgs?.length ? `<${t.typeArgs.map(Y).join(", ")}>` : ""}`;
      case "ArrayTypeNode":
        return `Array<${Y(t.elementType)}>`;
      case "UnionTypeNode":
        return t.types.map(Y).join(" | ");
      case "IntersectionTypeNode":
        return t.types.map(Y).join(" & ");
      case "FunctionTypeNode":
        return "function type";
      case "EffectTypeNode":
        return `Effect<${Y(t.success)}>`;
      case "RecordTypeNode":
        return `{ ${t.fields.map((e) => `${e.name.name}: ${Y(e.typeAnnotation)}`).join(", ")} }`;
      default:
        return t.kind;
    }
  },
  je = (t) => {
    if (!t) return !1;
    switch (t.kind) {
      case "FunctionTypeNode":
      case "EffectTypeNode":
        return !0;
      case "ParenthesizedTypeNode":
        return je(t.typeNode);
      case "ArrayTypeNode":
        return je(t.elementType);
      case "UnionTypeNode":
      case "IntersectionTypeNode":
        return t.types.some(je);
      case "RecordTypeNode":
        return t.fields.some((e) => je(e.typeAnnotation));
      case "TypeReferenceNode":
        return t.typeArgs?.some(je) ?? !1;
      default:
        return !1;
    }
  };
function pr(t, e, n) {
  if (e.body.kind !== "RecordSchema") return "";
  let i = e.body.fields,
    r = i.some((b) => je(b.typeAnnotation)),
    s = (b, k = !0) => (
      k &&
        r &&
        t.checkedDecoderSkips?.set(e.id.name, { span: e.id.span, reason: b }),
      ""
    );
  if (e.typeParams?.length)
    return s(
      "generic callback contracts are not supported; use a non-generic contract or explicit adapters",
    );
  if (!r) return "";
  let o = `${e.id.name}DecodeChecked`;
  if (
    t.bindings.has(o) ||
    t.declaredTypeNames.has(o) ||
    t.userImportBindings.has(o)
  )
    return "";
  let a = (b) =>
      ["String", "Number", "Boolean"].includes(b) &&
      !t.declaredTypeNames.has(b),
    p = (b) => {
      let k = b ? re(b) : void 0;
      return (
        k?.kind === "TypeReferenceNode" && !k.typeArgs?.length && a(k.name.name)
      );
    },
    d = (b) => {
      let k = re(b);
      return (
        k.kind === "TypeReferenceNode" &&
        k.name.name === "Void" &&
        !k.typeArgs?.length &&
        !t.declaredTypeNames.has("Void")
      );
    },
    c = (b, k = new Set()) => {
      if (!b) return !1;
      let T = re(b);
      if (T.kind === "LiteralTypeNode") return !0;
      if (T.kind === "ArrayTypeNode") return c(T.elementType, k);
      if (T.kind === "UnionTypeNode")
        return T.types.length > 0 && T.types.every((C) => c(C, k));
      if (T.kind !== "TypeReferenceNode") return !1;
      let I = T.name.name;
      return T.typeArgs?.length
        ? t.declaredTypeNames.has(I)
          ? !1
          : (I === "Option" && T.typeArgs.length === 1) ||
              ((I === "Array" || I === "ReadonlyArray") &&
                T.typeArgs.length === 1)
            ? c(T.typeArgs[0], k)
            : I === "Record" && T.typeArgs.length === 2
              ? c(T.typeArgs[0], k) && c(T.typeArgs[1], k)
              : !1
        : p(T) || t.checkedTaggedSchemas.has(I)
          ? !0
          : t.taggedUnionNames.has(I)
            ? u(I, k)
            : (t.runtimeSchemaNames.has(I) && !t.taggedUnionNames.has(I)) ||
              t.identityRecordSchemas.has(I) ||
              t.options.importedIdentitySchemas?.has(I) === !0 ||
              t.options.importedDataSchemas?.has(I) === !0;
    },
    u = (b, k) => {
      if (t.checkedTaggedSchemas.has(b)) return !0;
      if (
        k.has(b) ||
        !t.runtimeSchemaNames.has(b) ||
        t.recursiveTaggedUnions.has(b)
      )
        return !1;
      let T = t.taggedUnionSchemas.get(b);
      if (!T) return !1;
      let I = new Set(k).add(b);
      return T.variants.every((C) =>
        C.fields.every((D) => D.name.name !== "_tag" && c(D.typeAnnotation, I)),
      );
    },
    l = (b) => {
      let k = re(b);
      if (k.kind === "FunctionTypeNode") return { fn: k, option: !1 };
      if (
        k.kind === "TypeReferenceNode" &&
        k.name.name === "Option" &&
        k.typeArgs?.length === 1 &&
        !t.declaredTypeNames.has("Option")
      ) {
        let T = re(k.typeArgs[0]);
        if (T.kind === "FunctionTypeNode") return { fn: T, option: !0 };
      }
    },
    m = (b) => {
      let k = re(b);
      if (k.kind === "ArrayTypeNode") return k.elementType;
      if (
        k.kind === "TypeReferenceNode" &&
        (k.name.name === "Array" || k.name.name === "ReadonlyArray") &&
        k.typeArgs?.length === 1 &&
        !t.declaredTypeNames.has(k.name.name)
      )
        return k.typeArgs[0];
    },
    f = [];
  for (let b of i) {
    if (b.name.name === "__proto__")
      return s("callback field name '__proto__' is not supported");
    let k = l(b.typeAnnotation);
    if (k) {
      if (b.defaultValue)
        return s(`callback field '${b.name.name}' cannot have a default value`);
      f.push({ field: b, fn: k.fn, option: k.option, kind: "sync" });
    } else if (!c(b.typeAnnotation))
      return s(
        `field '${b.name.name}' uses unsupported type ${Y(b.typeAnnotation)}`,
      );
  }
  if (f.length === 0)
    return s(
      "nested callback fields are not supported; use direct callback or Option<callback> fields",
    );
  for (let b of f) {
    let { fn: k, field: T } = b;
    if (k.typeParams?.length)
      return s(`callback field '${T.name.name}' uses generic parameters`);
    for (let C = 0; C < k.params.length; C++) {
      let D = k.params[C];
      if (D.defaultValue)
        return s(`callback field '${T.name.name}' has a defaulted parameter`);
      if (D.isRest) {
        if (C !== k.params.length - 1)
          return s(
            `callback field '${T.name.name}' has a misplaced rest parameter`,
          );
        let _ = m(D.typeAnnotation);
        if (!_ || !c(_))
          return s(
            `callback field '${T.name.name}' rest parameter uses unsupported type ${Y(D.typeAnnotation)}`,
          );
      } else if (!c(D.typeAnnotation))
        return s(
          `callback field '${T.name.name}' parameter ${C + 1} uses unsupported type ${Y(D.typeAnnotation)}`,
        );
    }
    let I = re(k.returnType);
    if (I.kind === "EffectTypeNode") {
      if (!d(I.success) && !c(I.success))
        return s(
          `callback field '${T.name.name}' Effect success type ${Y(I.success)} is unsupported`,
        );
      b.kind = "effect";
      continue;
    }
    if (
      I.kind === "TypeReferenceNode" &&
      I.name.name === "Promise" &&
      !t.declaredTypeNames.has("Promise") &&
      I.typeArgs?.length === 1
    ) {
      let C = I.typeArgs[0];
      if (!d(C) && !c(C))
        return s(
          `callback field '${T.name.name}' Promise result type ${Y(C)} is unsupported`,
        );
      b.kind = "promise";
      continue;
    }
    if (d(I)) {
      b.kind = "void";
      continue;
    }
    if (c(I)) {
      b.kind = "sync";
      continue;
    }
    return s(
      `callback field '${T.name.name}' return type ${Y(k.returnType)} is unsupported`,
    );
  }
  let h = f.some((b) => b.kind === "effect");
  if (h) {
    let b = `${e.id.name}Checked`;
    if (
      t.declaredTypeNames.has(b) ||
      t.bindings.has(b) ||
      t.userImportBindings.has(b)
    )
      return "";
  }
  let y = `$funkscript${e.id.name}DecodeCheckedAdapters`;
  if (t.bindings.has(y) || t.userImportBindings.has(y))
    return s(
      `generated adapter name '${y}' conflicts with an existing binding`,
    );
  (t.addEffectImport("Schema"), (t.needsCheckedRecordDecoder = !0));
  let g = (b) => {
      let k = re(b);
      if (k.kind === "ArrayTypeNode")
        return `Schema.Array(${g(k.elementType)})`;
      if (k.kind === "TypeReferenceNode") {
        let T = t.checkedTaggedSchemas.get(k.name.name);
        if (T) {
          let I = T.variants
            .map((C) => {
              let D = [
                `($value as { readonly _tag?: unknown })._tag === ${JSON.stringify(C.name.name)}`,
              ];
              for (let _ of C.fields) {
                let U = _.typeAnnotation.name.name,
                  G = `($value as { readonly [key: string]: unknown })[${JSON.stringify(_.name.name)}]`;
                t.identityRecordSchemas.has(U) ||
                t.options.importedIdentitySchemas?.has(U)
                  ? D.push(`Schema.is(${U})(${G})`)
                  : D.push(
                      `typeof ${G} === ${JSON.stringify(U.toLowerCase())}`,
                    );
              }
              return `(${D.join(" && ")})`;
            })
            .join(" || ");
          return `Schema.declare(($value: unknown): $value is ${t.emitTypeNode(b)} => typeof $value === "object" && $value !== null && !globalThis.Array.isArray($value) && (${I}))`;
        }
        if (
          t.options.importedIdentitySchemas?.has(k.name.name) ||
          t.options.importedDataSchemas?.has(k.name.name) ||
          t.taggedUnionNames.has(k.name.name)
        )
          return k.name.name;
        if (
          !t.declaredTypeNames.has(k.name.name) &&
          k.name.name === "Option" &&
          k.typeArgs?.length === 1
        )
          return `Schema.Option(${g(k.typeArgs[0])})`;
        if (
          !t.declaredTypeNames.has(k.name.name) &&
          (k.name.name === "Array" || k.name.name === "ReadonlyArray") &&
          k.typeArgs?.length === 1
        )
          return `Schema.Array(${g(k.typeArgs[0])})`;
        if (
          !t.declaredTypeNames.has(k.name.name) &&
          k.name.name === "Record" &&
          k.typeArgs?.length === 2
        )
          return `Schema.Record(${g(k.typeArgs[0])}, ${g(k.typeArgs[1])})`;
      }
      return F(t, b);
    },
    E = (b) => (d(b) ? "Schema.Void" : g(b)),
    R = (b) => {
      let k = b.params.filter((C) => !C.isRest),
        T = b.params.find((C) => C.isRest),
        I = k.map((C) => g(C.typeAnnotation));
      if (T) {
        let C = m(T.typeAnnotation);
        return `Schema.TupleWithRest(Schema.Tuple([${I.join(", ")}]), [${g(C)}])`;
      }
      return `Schema.Tuple([${I.join(", ")}])`;
    },
    A = (b) =>
      `${b.isRest ? "..." : ""}${t.emitBindingTarget(b.name)}: ${t.emitTypeNode(b.typeAnnotation)}`,
    S = i
      .filter((b) => !l(b.typeAnnotation))
      .map((b) => {
        let k = b.defaultValue ? void 0 : $e(b.typeAnnotation),
          T;
        if (k)
          T = `Schema.OptionFromOptionalNullOr(${g(k)}, { onNoneEncoding: "omit" })`;
        else {
          if (((T = g(b.typeAnnotation)), b.refinement)) {
            let I = ge(b.refinement).map((C) => ve(t, C));
            T = `${T}.pipe(${I.join(", ")})`;
          }
          b.defaultValue &&
            (t.addEffectImport("Effect"),
            (T = `${T}.pipe(Schema.withDecodingDefaultType(Effect.sync(() => ${t.emitExpression(b.defaultValue)})))`));
        }
        return `${V(b.name.name)}: ${T}`;
      })
      .join(", "),
    $ = [],
    v = f
      .map((b, k) => {
        let { fn: T, kind: I, option: C, field: D } = b,
          _ = V(D.name.name),
          U = `$args${k}`,
          G = `$result${k}`;
        $.push(`const ${U} = ${R(T)};`);
        let J;
        if (I === "effect") {
          (t.checkedCallbackKinds.add("effect"), t.addEffectImport("Effect"));
          let X = re(T.returnType),
            Z = X.error ? t.emitTypeNode(X.error) : "never",
            ne = X.requirements ? t.emitTypeNode(X.requirements) : "never";
          ($.push(`const ${G} = ${E(X.success)};`),
            (J = `$funkscriptCheckedEffect(($value as (...values: unknown[]) => Effect.Effect<unknown, ${Z}, ${ne}>), ${U}, ${G})`));
        } else if (I === "promise") {
          t.checkedCallbackKinds.add("promise");
          let X = re(T.returnType);
          if (X.kind !== "TypeReferenceNode") return "";
          let Z = X.typeArgs?.[0];
          if (!Z) return "";
          ($.push(`const ${G} = ${E(Z)};`),
            (J = `$funkscriptCheckedPromise($value, ${U}, ${G})`));
        } else if (I === "void") {
          t.checkedCallbackKinds.add("void");
          let Z = T.params.some((ne) => ne.isRest)
            ? ""
            : `, ${T.params.length}`;
          J = `$funkscriptCheckedSyncVoid($value, ${U}${Z})`;
        } else
          (t.checkedCallbackKinds.add("sync"),
            $.push(`const ${G} = ${E(T.returnType)};`),
            (J = `$funkscriptCheckedSync($value, ${U}, ${G})`));
        let x = C
          ? (t.addEffectImport("Option"),
            `$value === null || $value === undefined ? Option.none() : Option.some(${J})`)
          : J;
        return `${_}: ($value: unknown) => ${x}`;
      })
      .join(", "),
    P = f.filter((b) => b.option).map((b) => JSON.stringify(b.field.name.name)),
    L =
      P.length > 0 ? `[] as const, [${P.join(", ")}] as const` : "[] as const",
    z = `const ${y} = (() => {
  const build = () => {
    ${$.join(`
    `)}
    return { ${v} };
  };
  let adapters: ReturnType<typeof build> | undefined;
  return () => (adapters ??= build());
})();`;
  if (h) {
    let b = f.filter((C) => C.kind === "effect"),
      k = b.map((C) => JSON.stringify(C.field.name.name)).join(" | "),
      T = b
        .map((C) => {
          let { fn: D, option: _ } = C,
            U = re(D.returnType),
            G = D.params.map(A).join(", "),
            J = t.emitTypeNode(U.success),
            x = U.error ? t.emitTypeNode(U.error) : "never",
            X = U.requirements ? t.emitTypeNode(U.requirements) : "never";
          t.addEffectImport("Effect");
          let Z = `Effect.Effect<${J}, ${x} | $funkscriptCallbackBoundaryError, ${X}>`,
            ne = `(${G}) => ${Z}`;
          return (
            _ && t.addEffectImport("Option"),
            `${V(C.field.name.name)}: ${_ ? `Option.Option<${ne}>` : ne}`
          );
        })
        .join("; "),
      I = `${e.id.name}Checked`;
    return `
${z}
${n}type ${I} = Omit<${e.id.name}, ${k}> & { ${T} };
${n}const ${o} = ($input: ${e.id.name}): ${I} => $funkscriptDecodeCheckedRecord($input, Schema.Struct({ ${S} }), ${y}(), ${L});`;
  }
  return `
${z}
${n}const ${o} = ($input: unknown): ${e.id.name} => $funkscriptDecodeCheckedRecord($input, Schema.Struct({ ${S} }), ${y}(), ${L});`;
}
var hs = new Set([
  "Schema",
  "String",
  "Number",
  "Boolean",
  "Array",
  "Option",
  "Record",
]);
function Nt(t) {
  if (!t.typeParams?.length) return !1;
  let e = new Set();
  for (let n of t.typeParams) {
    let i = n.name.name;
    if (e.has(i) || n.constraint || i === t.id.name || hs.has(i)) return !1;
    e.add(i);
  }
  return !0;
}
function An(t, e) {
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
function Pn(t, e, n) {
  return e.map((i) => {
    let r = i.fields
      .map(
        (s) =>
          `${V(s.name.name)}: ${F(t, s.typeAnnotation, { opaqueUnsupported: !0, deferRuntimeReferences: !0 })}`,
      )
      .join(", ");
    return `${n}${V(i.name.name)}: ${r ? `{ ${r} }` : "{}"}`;
  }).join(`,
`);
}
function In(t, e, n) {
  if (
    (e.body.kind !== "RecordSchema" &&
      e.body.kind !== "StructuralUnionSchema") ||
    !e.typeParams?.length
  )
    throw new Error("Expected a generic record or union schema");
  let i = e.typeParams.map((d) => d.name.name),
    r = new Set(i);
  if (
    t.unsafeSchemaBinding ||
    t.declaredTypeNames.has("Schema") ||
    t.bindings.has("Schema")
  )
    throw new w(
      "Generic data schemas require 'Schema' to refer to Effect Schema; rename the conflicting declaration or import.",
      e.span,
    );
  if (!Nt(e))
    throw new w(
      "Generic data schemas require distinct, unconstrained type parameters that do not shadow built-in schema names.",
      e.span,
    );
  let s = (d, c) => {
    if (c.has(d)) return !1;
    let u = t.genericSchemaDeclarations.get(d);
    if (
      !u ||
      (u.body.kind !== "RecordSchema" &&
        u.body.kind !== "StructuralUnionSchema")
    )
      return !0;
    let l = new Set(c).add(d),
      m = new Set(u.typeParams?.map((h) => h.name.name)),
      f = (h) =>
        h.kind === "ParenthesizedTypeNode"
          ? f(h.typeNode)
          : h.kind === "ArrayTypeNode"
            ? f(h.elementType)
            : h.kind === "UnionTypeNode"
              ? h.types.every(f)
              : h.kind === "RecordTypeNode"
                ? h.fields.every((y) => f(y.typeAnnotation))
                : h.kind !== "TypeReferenceNode"
                  ? !0
                  : (m.has(h.name.name) ||
                      !t.genericSchemaDeclarations.has(h.name.name) ||
                      s(h.name.name, l)) &&
                    (h.typeArgs?.every(f) ?? !0);
    return u.body.kind === "RecordSchema"
      ? u.body.fields.every((h) => f(h.typeAnnotation))
      : u.body.members.every(f);
  };
  if (!s(e.id.name, new Set()))
    throw new w(
      `Generic data schema '${e.id.name}' cannot use recursive generic schema factories.`,
      e.span,
    );
  let o = (d) => {
      if (d.kind === "ParenthesizedTypeNode") return o(d.typeNode);
      if (d.kind !== "TypeReferenceNode") return !1;
      let c = d.name.name;
      if (r.has(c)) return !d.typeArgs?.length;
      if (["String", "Number", "Boolean"].includes(c))
        return !d.typeArgs?.length && !t.declaredTypeNames.has(c);
      if (c === "Array" || c === "Option")
        return d.typeArgs?.length === 1 && o(d.typeArgs[0]);
      let u =
        t.genericDataSchemas.get(c) ??
        t.options.importedGenericDataSchemas?.get(c);
      return u !== void 0
        ? d.typeArgs?.length === u && d.typeArgs.every(o)
        : !d.typeArgs?.length &&
            ((t.runtimeSchemaNames.has(c) && !t.genericDataSchemas.has(c)) ||
              t.options.importedDataSchemas?.has(c) === !0);
    },
    a = (d) => {
      if (d.kind === "ParenthesizedTypeNode") return a(d.typeNode);
      if (d.kind === "LiteralTypeNode") return !0;
      if (d.kind === "ArrayTypeNode") return a(d.elementType);
      if (d.kind === "UnionTypeNode") return d.types.every(a);
      if (d.kind === "RecordTypeNode")
        return d.fields.every(
          (l) => l.name.name !== "__proto__" && a(l.typeAnnotation),
        );
      if (d.kind !== "TypeReferenceNode") return !1;
      let c = d.name.name;
      if (r.has(c)) return !d.typeArgs?.length;
      if (["String", "Number", "Boolean"].includes(c))
        return !d.typeArgs?.length && !t.declaredTypeNames.has(c);
      if (c === "Array" || c === "Option" || c === "JSNullish")
        return d.typeArgs?.length === 1 && a(d.typeArgs[0]);
      let u =
        t.genericDataSchemas.get(c) ??
        t.options.importedGenericDataSchemas?.get(c);
      return u !== void 0
        ? d.typeArgs?.length === u && d.typeArgs.every(o)
        : !d.typeArgs?.length &&
            ((t.runtimeSchemaNames.has(c) && !t.genericDataSchemas.has(c)) ||
              t.options.importedDataSchemas?.has(c) === !0);
    };
  if (e.body.kind === "RecordSchema") {
    for (let d of e.body.fields)
      if (d.name.name === "__proto__" || !a(d.typeAnnotation))
        throw new w(
          `Generic data schema '${e.id.name}' currently supports required, optional, or defaulted fields with primitive, local data-schema, type-parameter, array, union, verified generic application, or nested record types. Field '${d.name.name}' needs an explicit non-generic schema or contract.`,
          d.span,
        );
  } else
    for (let d of e.body.members)
      if (!a(d))
        throw new w(
          `Generic data schema '${e.id.name}' currently supports primitive, local data-schema, type-parameter, array, union, verified generic application, or nested required-record types in union members. Member '${t.emitTypeNode(d)}' needs an explicit non-generic schema or contract.`,
          d.span,
        );
  (t.addEffectImport("Schema"),
    t.addEffectImport("SchemaAST as $funkscriptSchemaAST"));
  let p = e.body;
  return t.withSchemaParameters(r, () => {
    let { typeParams: d, values: c, checks: u } = An(e.id.name, i);
    if (p.kind === "RecordSchema") {
      let l = p.fields.map((f) => {
          let h = f.defaultValue ? void 0 : $e(f.typeAnnotation);
          if (h) {
            let g = F(t, h);
            return `  ${V(f.name.name)}: Schema.OptionFromOptionalNullOr(${g}, { onNoneEncoding: "omit" })`;
          }
          let y = bt(t, f);
          return f.defaultValue
            ? (t.addEffectImport("Effect"),
              `  ${V(f.name.name)}: ${y}.pipe(Schema.withDecodingDefaultType(Effect.sync(() => ${t.emitExpression(f.defaultValue)})))`)
            : `  ${V(f.name.name)}: ${y}`;
        }).join(`,
`),
        m = `{ ${p.fields
          .map((f) => {
            let h = t.emitTypeNode(f.typeAnnotation);
            return `readonly ${V(f.name.name)}: ${h}`;
          })
          .join("; ")} }`;
      return `${n}const ${e.id.name} = ${d}(${c}) => {
${u}
  return Schema.Struct({
${l}
  });
};
${n}type ${e.id.name}<${i.join(", ")}> = ${m};`;
    } else {
      let l = p.members.map((f) => F(t, f)).join(", "),
        m = p.members.map((f) => t.emitTypeNode(f)).join(" | ");
      return `${n}const ${e.id.name} = ${d}(${c}) => {
${u}
  return Schema.Union([${l}]);
};
${n}type ${e.id.name}<${i.join(", ")}> = ${m};`;
    }
  });
}
function cr(t, e, n) {
  let i = e.id.name,
    r = n ? "export " : "";
  if (
    e.typeParams?.length &&
    e.body.kind !== "TypeSignatureSchema" &&
    e.body.kind !== "TaggedUnionSchema" &&
    e.body.kind !== "RecordSchema" &&
    e.body.kind !== "StructuralUnionSchema"
  )
    throw new w(
      "Generic runtime schemas are not supported yet; use a TypeScript type alias",
      e.span,
    );
  switch (e.body.kind) {
    case "RecordSchema": {
      if (t.recordContracts.has(i)) {
        let o = `${ji}$${i}`,
          a = t.emitTypeParameters(e.typeParams);
        return (
          `declare const ${o}: unique symbol;
${r}type ${i}${a} = ${t.emitTypeNode(ut(e.body))} & { readonly [${o}]?: never };` +
          pr(t, e, r)
        );
      }
      if (e.typeParams?.length) return In(t, e, r);
      t.addEffectImport("Schema");
      let s = e.body.fields.map((o) => {
        let a = V(o.name.name),
          p = o.defaultValue ? void 0 : $e(o.typeAnnotation);
        if (p) {
          let c = F(t, p);
          return `  ${a}: Schema.OptionFromOptionalNullOr(${c}, { onNoneEncoding: "omit" })`;
        }
        let d = bt(t, o);
        return o.defaultValue
          ? (t.addEffectImport("Effect"),
            `  ${a}: ${d}.pipe(Schema.withDecodingDefaultType(Effect.sync(() => ${t.emitExpression(o.defaultValue)})))`)
          : `  ${a}: ${d}`;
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
        p = o ? `<${e.typeParams.map(() => "never").join(", ")}>` : "",
        d = o ? `<${e.typeParams.map((f) => f.name.name).join(", ")}>` : "",
        c = (f) => {
          let h = new Set(),
            y = (g) => {
              g &&
                (g.kind === "TypeReferenceNode"
                  ? (h.add(g.name.name), g.typeArgs && g.typeArgs.forEach(y))
                  : g.kind === "FunctionTypeNode"
                    ? (g.params.forEach((E) => y(E.typeAnnotation)),
                      y(g.returnType))
                    : g.kind === "EffectTypeNode"
                      ? (y(g.success), y(g.error), y(g.requirements))
                      : g.kind === "RecordTypeNode"
                        ? g.fields.forEach((E) => y(E.typeAnnotation))
                        : g.kind === "IntersectionTypeNode" &&
                          g.types.forEach(y));
            };
          return (y(f), h);
        },
        u = e.body.variants.map((f) => {
          if (f.fields.length === 0) return `  ${f.name.name}: {}`;
          let h = f.fields
            .map(
              (y) =>
                `readonly ${y.name.name}: ${t.emitTypeNode(y.typeAnnotation)}`,
            )
            .join("; ");
          return `  ${f.name.name}: { ${h} }`;
        }).join(`;
`),
        l = e.body.variants.map((f) => {
          if (f.fields.length === 0) {
            let $ = `${o ? `${i}${p}` : i} & { readonly _tag: ${JSON.stringify(f.name.name)} }`;
            return `${r}const ${f.name.name}: ${$} = $${i}.${f.name.name}();`;
          }
          let h = new Set();
          for (let S of f.fields) for (let $ of c(S.typeAnnotation)) h.add($);
          let y = "";
          if (o) {
            let S = e.typeParams.filter((L) => h.has(L.name.name)),
              $ = e.typeParams.filter((L) => !h.has(L.name.name)),
              v = (L, z) => {
                let b = L.constraint
                  ? `${L.name.name} extends ${t.emitTypeNode(L.constraint)}`
                  : L.name.name;
                return z ? `${b} = never` : b;
              },
              P = [...S.map((L) => v(L, !1)), ...$.map((L) => v(L, !0))];
            y = `<${P.join(", ")}${P.length === 1 ? "," : ""}>`;
          }
          let g = f.fields
              .map((S) => `${S.name.name}: ${t.emitTypeNode(S.typeAnnotation)}`)
              .join(", "),
            E = f.fields.map((S) => S.name.name).join(", "),
            A = `${o ? `${i}${d}` : i} & { readonly _tag: ${JSON.stringify(f.name.name)} }`;
          return `${r}const ${f.name.name} = ${y}(${g}): ${A} => $${i}.${f.name.name}({ ${E} });`;
        }).join(`
`),
        m = "";
      if (!o && !t.recursiveTaggedUnions.has(i)) {
        t.addEffectImport("Schema");
        let f = Pn(t, e.body.variants, "  ");
        m = `
${r}const ${i} = Schema.TaggedUnion({
${f}
});
${r}const ${i}FromUnknown = (input: unknown): ${i} => Schema.decodeUnknownSync(${i})(input);`;
      } else if (o && t.genericDataSchemas.has(i)) {
        (t.addEffectImport("Schema"),
          t.addEffectImport("SchemaAST as $funkscriptSchemaAST"));
        let f = e.typeParams.map((S) => S.name.name),
          h = new Set(f),
          { typeParams: y, values: g, checks: E } = An(i, f),
          R = e.body.variants,
          A = t.withSchemaParameters(h, () => Pn(t, R, "    "));
        m = `

${r}const ${i} = ${y}(${g}) => {
${E}
  return Schema.TaggedUnion({
${A}
  });
};`;
      }
      return `${r}type ${i}${s} = Data.TaggedEnum<{
${u}
}>;
const $${i} = Data.taggedEnum<${i}${a}>();
${l}${m}`;
    }
    case "StructuralUnionSchema": {
      if (e.typeParams?.length) return In(t, e, r);
      t.addEffectImport("Schema");
      let s = e.body.members.map((o) => F(t, o)).join(", ");
      return `${r}const ${i} = Schema.Union([${s}]);
${r}type ${i} = typeof ${i}.Type;
${r}const ${i}FromUnknown = (input: unknown): ${i} => Schema.decodeUnknownSync(${i})(input);`;
    }
    case "RefinementSchema": {
      let s = ge(e.body.refinement),
        o = rr(s);
      if (o.length > 0) {
        (t.addEffectImport("Schema"), t.addEffectImport("Brand"));
        let d = F(t, e.body.baseType),
          c = s.map((f) => ve(t, f)),
          u =
            e.body.baseType.kind === "TypeReferenceNode" &&
            e.body.baseType.name.name === "Int"
              ? "number"
              : t.emitTypeNode(e.body.baseType),
          l = o.map((f) => `Brand.Brand<${JSON.stringify(f)}>`).join(" & "),
          m = `${u} & ${l}`;
        return `${r}const ${i} = ${d}.pipe(${c.join(", ")});
${r}type ${i} = ${m};
${r}const ${i}FromUnknown = (input: unknown): ${i} => Schema.decodeUnknownSync(${i})(input);`;
      }
      t.addEffectImport("Schema");
      let a = F(t, e.body.baseType),
        p = ge(e.body.refinement).map((d) => ve(t, d));
      return `${r}const ${i} = ${a}.pipe(${p.join(", ")});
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
            ? (s = F(t, o))
            : o.kind === "TypeReferenceNode" &&
                !Ue[o.name.name] &&
                o.name.name !== "Duration" &&
                o.name.name !== "UUID" &&
                !t.declaredTypeNames.has(o.name.name) &&
                o.name.name !== "Option" &&
                o.name.name !== "Array" &&
                o.name.name !== "Record"
              ? (s = t.options.importedSchemas?.get(e.id.name) ?? Ze(t, o))
              : (s = t.options.importedSchemas?.get(e.id.name) ?? F(t, o)),
        `${r}const ${i} = ${s};
${r}type ${i} = typeof ${i}.Type;
${r}const ${i}FromUnknown = (input: unknown): ${i} => Schema.decodeUnknownSync(${i})(input);`
      );
    }
    case "ImportedTsSchema": {
      t.addEffectImport("Schema");
      let s =
        t.options.importedSchemas?.get(e.id.name) ?? Ze(t, e.body.typeNode);
      return `${r}const ${i} = ${s};
${r}type ${i} = typeof ${i}.Type;
${r}const ${i}FromUnknown = (input: unknown): ${i} => Schema.decodeUnknownSync(${i})(input);`;
    }
  }
}
function dr(t) {
  let e = new Set(),
    n = new Map();
  for (let o of t) {
    let a = o.kind === "ExportDeclaration" ? o.declaration : o;
    if (a.kind !== "SchemaDeclaration" || a.body.kind !== "TaggedUnionSchema")
      continue;
    let p = new Set();
    for (let d of a.body.variants)
      for (let c of d.fields) se(c.typeAnnotation, p);
    n.set(a.id.name, p);
  }
  let i = new Map(),
    r = [],
    s = (o) => {
      let a = i.get(o);
      if (a !== "done") {
        if (a === "visiting") {
          let p = r.indexOf(o);
          if (p !== -1) for (let d of r.slice(p)) e.add(d);
          return;
        }
        (i.set(o, "visiting"), r.push(o));
        for (let p of n.get(o) ?? []) n.has(p) && s(p);
        (r.pop(), i.set(o, "done"));
      }
    };
  for (let o of n.keys()) s(o);
  return e;
}
function se(t, e) {
  if (t)
    switch (t.kind) {
      case "TypeReferenceNode":
        e.add(t.name.name);
        for (let n of t.typeArgs ?? []) se(n, e);
        break;
      case "ArrayTypeNode":
        se(t.elementType, e);
        break;
      case "UnionTypeNode":
      case "IntersectionTypeNode":
        for (let n of t.types) se(n, e);
        break;
      case "RecordTypeNode":
        for (let n of t.fields) se(n.typeAnnotation, e);
        break;
      case "ParenthesizedTypeNode":
        se(t.typeNode, e);
        break;
      case "FunctionTypeNode":
        for (let n of t.params) se(n.typeAnnotation, e);
        se(t.returnType, e);
        break;
      case "EffectTypeNode":
        (se(t.success, e), se(t.error, e), se(t.requirements, e));
        break;
    }
}
function ur(t, e) {
  let n = t.emitExpression(e);
  return e.kind === "RecordExpression" ? `(${n})` : n;
}
function Rt(t, e) {
  return `${t.emitExpression(e.object)}[${t.emitExpression(e.index)}]`;
}
function vn(t, e) {
  if (e.kind === "BindingDeclaration") return t.emitBindingDeclaration(e);
  if (e.kind === "AssignmentStatement")
    return `${e.target.kind === "Identifier" ? e.target.name : e.target.kind === "IndexExpression" ? Rt(t, e.target) : e.target.path.map((i) => i.name).join(".")} = ${t.emitExpression(e.value)};`;
  if (e.kind === "ReturnStatement") {
    if (
      (e.argument.kind === "Identifier" ||
        e.argument.kind === "UpperIdentifier") &&
      e.argument.name === "Void"
    )
      return "return;";
    let n = t.emitExpression(e.argument);
    return e.argument.kind === "BinaryExpression" ||
      (n.startsWith("(") && n.endsWith(")"))
      ? `return ${n};`
      : `return (${n});`;
  }
  return e.kind === "WhenStatement"
    ? At(t, e)
    : `${t.emitExpression(e.expression)};`;
}
function At(t, e, n = !1) {
  let i = t.emitExpression(e.condition);
  if (e.isEarlyReturn) {
    let p = e.consequent;
    return n &&
      p.kind === "CallExpression" &&
      p.callee.kind === "MemberExpression" &&
      p.callee.object.kind === "UpperIdentifier" &&
      p.callee.object.name === "Effect" &&
      p.callee.property.name === "fail"
      ? `if (${i}) return yield* ${Ce(t, p)};`
      : `if (${i}) return ${t.emitExpression(p)};`;
  }
  let r = e.consequent,
    s = r.statements.map((p) => "  " + vn(t, p)).join(`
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
function Ce(t, e) {
  if (e.kind === "JsExpression") return t.emitJsExpression(e);
  if (e.kind === "ParBlockExpression") return wn(t, e);
  if (e.kind === "EffectBlockExpression") return Cn(t, e);
  if (e.kind === "CallExpression" && e.callee.kind === "MemberExpression") {
    let n = e.callee.object;
    if (n.kind === "UpperIdentifier")
      return Ie.has(n.name) ||
        t.effectModuleBindings.has(n.name) ||
        t.isImportedNamespace(n.name) ||
        n.name === "Promise"
        ? (Ie.has(n.name) &&
            !t.isUserBinding(n.name) &&
            t.addEffectImport(n.name),
          `${n.name}.${t.emitMemberProperty(e.callee)}(${e.args.map((i) => t.emitExpression(i)).join(", ")})`)
        : `(yield* ${n.name}).${e.callee.property.name}(${e.args.map((i) => t.emitExpression(i)).join(", ")})`;
  }
  return t.emitExpression(e);
}
function Cn(t, e) {
  t.addEffectImport("Effect");
  let n = e.body.map((o) =>
      o.kind === "EffectBindStatement"
        ? `  const ${t.emitBindingTarget(o.id)} = yield* ${O(Ce(t, o.effect), 2)};`
        : o.kind === "EffectDiscardStatement"
          ? `  yield* ${O(Ce(t, o.effect), 2)};`
          : o.kind === "BindingDeclaration"
            ? O(`  ${t.emitBindingDeclaration(o)}`, 2)
            : o.kind === "AssignmentStatement"
              ? `  ${o.target.kind === "Identifier" ? o.target.name : o.target.kind === "IndexExpression" ? Rt(t, o.target) : o.target.path.map((p) => p.name).join(".")} = ${O(t.emitExpression(o.value), 2)};`
              : o.kind === "WhenStatement"
                ? O(`  ${At(t, o, !0)}`, 2)
                : "",
    ).join(`
`),
    r =
      (e.finalExpression.kind === "Identifier" ||
        e.finalExpression.kind === "UpperIdentifier") &&
      e.finalExpression.name === "Void"
        ? "  return;"
        : `  return ${O(t.emitExpression(e.finalExpression), 2)};`,
    s = `Effect.gen(function* () {
${n}
${r}
})`;
  return e.unscoped ? s : `Effect.scoped(${s})`;
}
function wn(t, e) {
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
      let y = h ? f.id.name : `__funkscriptPar${o++}`;
      for (; !h && s.includes(y);) y = `__funkscriptPar${o++}`;
      let g = Ce(t, f.effect);
      (n.push(`      ${h ? y : JSON.stringify(y)}: ${g}`),
        r.push({ resultKey: y, target: f.id }),
        h && i.push(y));
    } else if (f.kind === "EffectDiscardStatement") {
      let h = Ce(t, f.effect);
      n.push(`      _: ${h}`);
    }
  let p = e.concurrency ? t.emitExpression(e.concurrency) : '"inherit"',
    c = `Effect.all(${`{
${n.join(`,
`)}
    }`}, { concurrency: ${p} })`;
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
    return c;
  let l = t.emitExpression(e.finalExpression),
    m = e.finalExpression.kind === "RecordExpression" ? `(${l})` : l;
  if (a) {
    let f = "__funkscriptParResult";
    for (; s.includes(f);) f += "_";
    let h = r.map(
      ({ resultKey: y, target: g }) =>
        `  const ${t.emitBindingTarget(g)} = ${f}[${JSON.stringify(y)}];`,
    ).join(`
`);
    return `Effect.map(${c}, (${f}) => {
${h}
  return ${m};
})`;
  }
  return `Effect.map(${c}, ({ ${i.join(", ")} }) => ${m})`;
}
function lr(t, e) {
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
function Dn(t) {
  return t.kind === "Identifier" || t.kind === "UpperIdentifier"
    ? t.name
    : t.kind === "MemberExpression"
      ? Dn(t.object)
      : t.kind === "CallExpression"
        ? Dn(t.callee)
        : null;
}
function fr(t) {
  return Tt.has(t);
}
var Pt = {
  decodeJson: "Schema.decodeUnknownEffect",
  decodeJsonSync: "Schema.decodeUnknownSync",
  encodeJson: "Schema.encodeEffect",
  encodeJsonSync: "Schema.encodeSync",
};
function gs(t) {
  let e = !1;
  return (
    Re(t, (n) => {
      if (e) return !1;
      if (
        n.kind === "JSXElement" ||
        n.kind === "JSXSelfClosingElement" ||
        n.kind === "JSXExpressionContainer"
      )
        return ((e = !0), !1);
    }),
    e
  );
}
var It = class {
  constructor(e, n, i = {}) {
    this.program = e;
    this.options = i;
    ((this.modularEffectImports = i.modularEffectImports ?? !1),
      (this.preserveFunImports = i.preserveFunImports ?? !1));
    for (let [c, u] of i.importedRecordContracts ?? [])
      this.recordContracts.set(c, u);
    for (let [c, u] of i.importedNullishSchemas ?? [])
      this.nullishSchemaFields.set(c, new Map(u));
    for (let [c, u] of i.importedSchemaFields ?? [])
      this.schemaRecordFields.set(c, [...u]);
    for (let [c, u] of i.importedTaggedUnionVariants ?? []) {
      "recursiveSchema" in u &&
        u.recursiveSchema &&
        this.recursiveTaggedUnions.add(c);
      let l = u.returnedVariant;
      if (l) {
        this.importedTaggedFactories.set(c, l);
        continue;
      }
      (this.taggedUnionVariants.set(c, new Set(u)),
        this.importedTaggedUnionNames.add(c));
      let m = u.typeParameters;
      m && this.taggedUnionParameters.set(c, m);
    }
    let r = !1,
      s = (n ?? e)?.body ?? [];
    for (let c of s) {
      let u = c.kind === "ExportDeclaration" ? c.declaration : c;
      u.kind === "SchemaDeclaration" &&
        Re(u, (l) => {
          if (
            i.validateImportedGenericSchemas &&
            l.kind === "TypeReferenceNode" &&
            l.typeArgs?.length &&
            i.importedRecordContracts?.has(l.name.name) &&
            !i.importedGenericDataSchemas?.has(l.name.name) &&
            !i.importedGenericContracts?.has(l.name.name)
          )
            throw new w(
              `Cannot derive a runtime schema for imported generic '${l.name.name}' here. Instantiate its schema factory explicitly.`,
              l.span,
            );
        });
    }
    for (let c of s) {
      let u = c.kind === "ExportDeclaration" ? c.declaration : c;
      if (c.kind === "ImportDeclaration") {
        for (let l of c.specifiers)
          l.local.name === "Schema" &&
            (c.isTypeOnly ||
              l.isTypeOnly ||
              c.source.raw !== '"effect"' ||
              l.imported.name !== "Schema") &&
            (r = !0);
        if (
          (c.namespaceBinding?.name === "Schema" &&
            (c.isTypeOnly || c.source.raw !== '"effect/Schema"') &&
            (r = !0),
          !c.isTypeOnly)
        ) {
          for (let l of c.specifiers)
            l.isTypeOnly || this.userImportBindings.add(l.local.name);
          c.namespaceBinding &&
            (this.userImportBindings.add(c.namespaceBinding.name),
            this.moduleNamespaceBindings.add(c.namespaceBinding.name));
        }
      }
      if (c.kind === "ImportDeclaration" && c.source.raw === '"effect"')
        for (let l of c.specifiers) this.userEffectBindings.add(l.local.name);
      if (c.kind === "ImportDeclaration" && c.source.raw === '"es-toolkit"')
        for (let l of c.specifiers)
          this.userEsToolkitBindings.add(l.local.name);
      if (
        c.kind === "ImportDeclaration" &&
        /^"effect(?:\/|")/.test(c.source.raw)
      ) {
        for (let l of c.specifiers) this.effectModuleBindings.add(l.local.name);
        c.namespaceBinding &&
          (this.effectModuleBindings.add(c.namespaceBinding.name),
          c.source.raw === `"effect/${c.namespaceBinding.name}"` &&
            this.userEffectBindings.add(c.namespaceBinding.name));
      }
      ((u.kind === "SchemaDeclaration" ||
        u.kind === "ErrorDeclaration" ||
        u.kind === "ServiceDeclaration") &&
        this.declaredTypeNames.add(u.id.name),
        u.kind === "BindingDeclaration" &&
          "name" in u.id &&
          this.bindings.set(u.id.name, u));
    }
    this.unsafeSchemaBinding = r;
    let o = new Set();
    for (let [c] of this.recordContracts) o.add(c);
    for (let c of s) {
      let u = c.kind === "ExportDeclaration" ? c.declaration : c;
      u.kind === "SchemaDeclaration" &&
        u.body.kind === "TypeSignatureSchema" &&
        (o.add(u.id.name),
        u.typeParams?.length ||
          this.typeSignatureSchemas.set(u.id.name, u.body.signature));
    }
    for (let c of s) {
      let u = c.kind === "ExportDeclaration" ? c.declaration : c;
      if (u.kind === "SchemaDeclaration" && u.body.kind === "RecordSchema") {
        let l = new Map();
        for (let m of u.body.fields) {
          let f = this.unwrapTypeAlias(m.typeAnnotation);
          f?.kind === "TypeReferenceNode" &&
            f.name.name === "JSNullish" &&
            l.set(m.name.name, f);
        }
        l.size && this.nullishSchemaFields.set(u.id.name, l);
      }
    }
    let a = (c) =>
        c.kind === "LiteralTypeNode"
          ? !0
          : c.kind === "UnionTypeNode"
            ? c.types.every(a)
            : c.kind === "ParenthesizedTypeNode"
              ? a(c.typeNode)
              : c.kind === "TypeReferenceNode" &&
                !c.typeArgs?.length &&
                ((["String", "Number", "Boolean"].includes(c.name.name) &&
                  !this.declaredTypeNames.has(c.name.name)) ||
                  this.identityRecordSchemas.has(c.name.name)),
      p = !0;
    for (; p;) {
      p = !1;
      for (let c of s) {
        let u = c.kind === "ExportDeclaration" ? c.declaration : c;
        u.kind !== "SchemaDeclaration" ||
          u.body.kind !== "RecordSchema" ||
          u.typeParams?.length ||
          this.identityRecordSchemas.has(u.id.name) ||
          (u.body.fields.every((l) => !l.defaultValue && a(l.typeAnnotation)) &&
            (this.identityRecordSchemas.add(u.id.name), (p = !0)));
      }
    }
    for (let c of s) {
      let u = c.kind === "ExportDeclaration" ? c.declaration : c;
      if (
        u.kind === "SchemaDeclaration" &&
        u.body.kind === "TaggedUnionSchema"
      ) {
        (this.taggedUnionNames.add(u.id.name),
          this.taggedUnionSchemas.set(u.id.name, u.body),
          this.taggedUnionParameters.set(u.id.name, u.typeParams ?? []),
          this.importedTaggedUnionNames.delete(u.id.name),
          this.taggedUnionVariants.set(
            u.id.name,
            new Set(u.body.variants.map((l) => l.name.name)),
          ));
        for (let l of u.body.variants)
          this.variantFields.set(
            l.name.name,
            l.fields.map((m) => m.name.name),
          );
      }
    }
    for (let c of s) {
      let u = c.kind === "ExportDeclaration" ? c.declaration : c;
      u.kind === "SchemaDeclaration" &&
        u.body.kind === "TaggedUnionSchema" &&
        !u.typeParams?.length &&
        u.body.variants.length > 0 &&
        u.body.variants.every((l) =>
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
        this.checkedTaggedSchemas.set(u.id.name, u.body);
    }
    let d = !0;
    for (; d;) {
      d = !1;
      for (let c of s) {
        let u = c.kind === "ExportDeclaration" ? c.declaration : c;
        if (
          u.kind === "SchemaDeclaration" &&
          u.body.kind === "RecordSchema" &&
          !o.has(u.id.name)
        ) {
          let l = new Set(o);
          for (let m of u.typeParams ?? []) l.delete(m.name.name);
          xi(u.body, l) && (o.add(u.id.name), (d = !0));
        }
      }
    }
    for (let c of dr(s)) this.recursiveTaggedUnions.add(c);
    for (let c of s) {
      let u = c.kind === "ExportDeclaration" ? c.declaration : c;
      u.kind === "SchemaDeclaration" &&
        (u.body.kind === "RecordSchema" &&
          this.schemaRecordFields.set(u.id.name, u.body.fields),
        u.body.kind === "RecordSchema" && o.has(u.id.name)
          ? this.recordContracts.set(u.id.name, ut(u.body))
          : ((u.body.kind === "RecordSchema" && !o.has(u.id.name)) ||
              u.body.kind === "StructuralUnionSchema" ||
              (u.body.kind === "TaggedUnionSchema" &&
                !u.typeParams?.length &&
                !this.recursiveTaggedUnions.has(u.id.name)) ||
              u.body.kind === "RefinementSchema" ||
              u.body.kind === "TsDerivedSchema" ||
              u.body.kind === "ImportedTsSchema") &&
            this.runtimeSchemaNames.add(u.id.name));
    }
    for (let c of s) {
      let u = c.kind === "ExportDeclaration" ? c.declaration : c;
      u.kind !== "SchemaDeclaration" ||
        !u.typeParams?.length ||
        this.recordContracts.has(u.id.name) ||
        (u.body.kind === "RecordSchema" ||
        u.body.kind === "StructuralUnionSchema"
          ? (this.genericDataSchemas.set(u.id.name, u.typeParams.length),
            this.genericSchemaDeclarations.set(u.id.name, u))
          : u.body.kind === "TaggedUnionSchema" &&
            this.canEmitGenericTaggedUnion(u) &&
            (this.genericDataSchemas.set(u.id.name, u.typeParams.length),
            this.genericSchemaDeclarations.set(u.id.name, u)));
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
  needsWithDefault = !1;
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
  checkedDecoderSkips = new Map();
  identityRecordSchemas = new Set();
  schemaRecordFields = new Map();
  jsxSyntaxCache;
  serviceLayerNameCache;
  checkedTaggedSchemas = new Map();
  taggedUnionNames = new Set();
  taggedUnionSchemas = new Map();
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
  hasJsxSyntax() {
    return (
      (this.jsxSyntaxCache ??= this.program ? gs(this.program) : !1),
      this.jsxSyntaxCache
    );
  }
  propsRecordType(e) {
    if (!this.hasJsxSyntax()) return;
    let n = e;
    if (
      (n?.kind === "TypeReferenceNode" &&
        n.name.name === "SchemaInput" &&
        n.typeArgs?.length === 1 &&
        (n = n.typeArgs[0]),
      n?.kind !== "TypeReferenceNode")
    )
      return;
    let i = this.schemaRecordFields.get(n.name.name);
    if (i?.some((r) => r.defaultValue))
      return {
        kind: "RecordTypeNode",
        fields: i.map((r) => ({
          kind: "RecordTypeField",
          name: r.name,
          typeAnnotation: r.typeAnnotation,
          defaultValue: r.defaultValue,
          span: r.span,
        })),
        span: n.span,
      };
  }
  addEffectImport(e) {
    this.effectImports.add(e);
  }
  requireWithDefault() {
    this.needsWithDefault = !0;
  }
  serviceLayerName() {
    if (this.serviceLayerNameCache) return this.serviceLayerNameCache;
    let e =
        this.declaredTypeNames.has("Layer") ||
        this.bindings.has("Layer") ||
        (this.userImportBindings.has("Layer") &&
          !this.userEffectBindings.has("Layer")),
      n = e ? "$funkscriptServiceLayer" : "Layer";
    return (
      (this.serviceLayerNameCache = n),
      this.addEffectImport(e ? "Layer as $funkscriptServiceLayer" : "Layer"),
      n
    );
  }
  emit() {
    let e =
        this.program?.body.map((a) => this.emitTopLevelDeclaration(a)) ?? [],
      n = "",
      i = Array.from(this.effectImports).filter((a) => {
        let p = /^(.+?)\s+as\s+(.+)$/.exec(a),
          d = p ? p[2] : a;
        return kt[p ? p[1] : a]
          ? !this.userImportBindings.has(d)
          : !this.userEffectBindings.has(d);
      }),
      r = (a, p) => {
        if (this.modularEffectImports) return p;
        let d = this.program?.body.find(
          (l) =>
            l.kind === "ImportDeclaration" &&
            (l.source.raw === JSON.stringify(a) || l.source.raw === `'${a}'`) &&
            !l.isSideEffect &&
            !l.isTypeOnly &&
            !l.defaultBinding &&
            !l.namespaceBinding &&
            l.specifiers.length > 0,
        );
        if (!d || d.kind !== "ImportDeclaration") return p;
        let c = this.program.body.indexOf(d);
        return (
          (e[c] = ""),
          [
            ...d.specifiers.map(
              (l) =>
                `${l.isTypeOnly ? "type " : ""}${l.imported.name}${l.imported.name === l.local.name ? "" : ` as ${l.local.name}`}`,
            ),
            ...p,
          ]
        );
      };
    if (i.length > 0)
      if (this.modularEffectImports)
        for (let a of i.sort()) {
          let p = /^(.+?)\s+as\s+(.+)$/.exec(a),
            d = p ? p[1] : a,
            c = p ? p[2] : a,
            u = kt[d];
          if (d === "pipe") {
            let l = c === d ? "pipe" : `pipe as ${c}`;
            n += `import { ${l} } from "effect/Function";
`;
          } else if (u) {
            let l = c === d ? d : `${d} as ${c}`;
            n += `import { ${l} } from ${JSON.stringify(u)};
`;
          } else
            n += `import * as ${c} from "effect/${d}";
`;
        }
      else {
        let a = new Map();
        for (let p of i.sort()) {
          let d = /^(.+?)\s+as\s+(.+)$/.exec(p),
            c = d ? d[1] : p,
            u = kt[c] ?? "effect",
            l = a.get(u) ?? [];
          (l.push(p), a.set(u, l));
        }
        for (let p of [...a.keys()].sort()) {
          let d = a.get(p),
            c = r(p, d);
          n += `import { ${c.join(", ")} } from ${JSON.stringify(p)};
`;
        }
      }
    let s = Array.from(this.esToolkitImports)
      .filter((a) => !this.userEsToolkitBindings.has(a))
      .map((a) => (a === "slug" ? "kebabCase as slug" : a))
      .sort((a, p) => a.localeCompare(p));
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
        this.checkedCallbackKinds.has("promise") &&
          a.push("checkedPromise as $funkscriptCheckedPromise"),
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
    let o = tr({
      fromNullishOrElse: this.needsFromNullishOrElse,
      fromNullishOr: this.needsFromNullishOr,
      optionTry: this.needsOptionTry,
      withDefault: this.needsWithDefault,
    });
    return (
      o.length > 0 &&
        (n += `import { ${o.join(", ")} } from "funkscript/runtime";
`),
      (n += er({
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
    return un(this, e, n);
  }
  emitSchemaDeclaration(e, n) {
    return cr(this, e, n);
  }
  emitSchemaTypeField(e, n) {
    return F(this, e, n);
  }
  emitErrorDeclaration(e, n) {
    return pn(this, e, n);
  }
  emitServiceDeclaration(e, n) {
    return cn(this, e, n);
  }
  isPrimitiveType(e) {
    return mt(e);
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
        let s = this.nullishSchemaFields.get(r.name.name)?.get(e.property.name);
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
          let d = void 0;
          this.nativeCategories.set(e.name, d);
        }
        let p = this.nativeCategories.get(e.name);
        if (p) return p.has(n);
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
        for (let d of s) r(d, o, a);
        return;
      }
      let p = s;
      if (p.kind === "Identifier" && typeof p.name == "string") {
        if (
          (o?.kind === "MemberExpression" && a === "property") ||
          (o?.kind === "FieldEntry" && a === "key")
        )
          return;
        if (n.has(p.name))
          throw new w(
            `Defaulted record field cannot reference its own record parameter '${p.name}'`,
            p.span,
          );
        if (i.has(p.name))
          throw new w(
            `Parameter '${p.name}' cannot be referenced in a default value before its declaration`,
            p.span,
          );
      }
      for (let [d, c] of Object.entries(p))
        d !== "span" &&
          d !== "typeAnnotation" &&
          d !== "returnType" &&
          r(c, p, d);
    };
    r(e);
  }
  emitBindingDeclaration(e, n = !1) {
    return dn(this, e, n);
  }
  emitBindingValue(e, n) {
    return n
      ? this.withEmitContext({ contextualRecord: !0 }, () =>
          this.emitExpression(e),
        )
      : this.emitExpression(e);
  }
  emitBindingTarget(e) {
    if (e.kind === "Identifier" || e.kind === "UpperIdentifier") return e.name;
    if (e.kind === "VariablePattern") return e.name.name;
    if (e.kind === "WildcardPattern" || e.kind === "LiteralPattern") return "";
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
    return oe(e);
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
      case "RegexLiteral": {
        let n = e.raw.lastIndexOf("/"),
          i = e.raw.slice(n + 1);
        if (i.includes("v")) {
          let r = e.raw.slice(1, n);
          return `new globalThis.RegExp(${JSON.stringify(r)}, ${JSON.stringify(i)})`;
        }
        return e.raw;
      }
      case "BooleanLiteral":
        return e.value ? "true" : "false";
      case "Identifier":
      case "UpperIdentifier":
        if (this.recordContracts.has(e.name))
          throw new w(
            `${e.name} is a compile-time record contract, not a runtime schema. Validate data separately and use an explicit checked callback boundary for foreign functions.`,
            e.span,
          );
        if (e.name === "Void") return "undefined";
        if (e.name === "dbg" && !this.isUserBinding("dbg"))
          return "((__v: any) => { console.log(__v); return __v; })";
        if (
          (Ie.has(e.name) &&
            !Ki.has(e.name) &&
            !this.isUserBinding(e.name) &&
            this.effectImports.add(e.name),
          !this.emitCtx.suppressRecordDefaults)
        ) {
          let n = this.recordFields(e.name);
          if (n) {
            let i = [...n.entries()].filter(([r, s]) => s.defaultBinding);
            if (i.length > 0)
              return `({ ...${e.name}, ${i.map(([r, s]) => `${r}: ${s.defaultBinding}`).join(", ")} })`;
          }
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
      case "ServiceLayerExpression": {
        let n = this.serviceLayerName(),
          i =
            e.implementation.kind === "RecordExpression" ? "succeed" : "effect";
        return `${n}.${i}(${this.emitExpression(e.service)}, ${this.emitExpression(e.implementation)})`;
      }
      case "MemberExpression": {
        let n = e.property.name;
        if (
          n === "decodeJson" ||
          n === "decodeJsonSync" ||
          n === "encodeJson" ||
          n === "encodeJsonSync"
        ) {
          this.effectImports.add("Schema");
          let a = this.emitExpression(e.object),
            p = "Schema.decodeUnknownEffect";
          return (
            n === "decodeJsonSync"
              ? (p = "Schema.decodeUnknownSync")
              : n === "encodeJson"
                ? (p = "Schema.encodeEffect")
                : n === "encodeJsonSync" && (p = "Schema.encodeSync"),
            `${p}(Schema.fromJsonString(${a}))`
          );
        }
        let i = this.recordField(e);
        if (i?.defaultBinding) return i.defaultBinding;
        let r = this.withEmitContext({ suppressRecordDefaults: !0 }, () =>
            this.emitExpression(e.object),
          ),
          o = `${e.object.kind === "BinaryExpression" || e.object.kind === "UnaryExpression" ? `(${r})` : r}.${this.emitMemberProperty(e)}`;
        return i?.optional
          ? (this.effectImports.add("Option"), `Option.fromNullishOr(${o})`)
          : o;
      }
      case "IndexExpression": {
        let n = this.recordField(e);
        if (n?.defaultBinding) return n.defaultBinding;
        let i = this.withEmitContext({ suppressRecordDefaults: !0 }, () =>
            this.emitExpression(e.object),
          ),
          s = `${e.object.kind === "BinaryExpression" || e.object.kind === "UnaryExpression" ? `(${i})` : i}[${this.emitExpression(e.index)}]`;
        return n?.optional
          ? (this.effectImports.add("Option"), `Option.fromNullishOr(${s})`)
          : e.index.kind === "StringLiteral"
            ? s
            : ((this.needsFromNullishOr = !0), `fromNullishOr(${s})`);
      }
      case "RecordExpression":
        return this.emitRecordExpression(e);
      case "ArrayExpression":
        return `[${e.elements.map((n) => this.emitExpression(n)).join(", ")}]`;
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
        throw new w(
          `Effect.${e.property.name} was removed; use Effect.${n} instead.`,
          e.span,
        );
    }
    return e.property.name;
  }
  emitMutativeRecipe(e) {
    return lr(this, e);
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
    if (e.isTailCall) return `new $TailNext(${Bi(this, e)})`;
    if (
      !this.isUserBinding("dbg") &&
      e.callee.kind === "Identifier" &&
      e.callee.name === "dbg"
    )
      return this.emitDbg(e.args);
    if (
      e.callee.kind === "Identifier" &&
      !this.isUserBinding(e.callee.name) &&
      e.callee.name in Pt
    ) {
      this.effectImports.add("Schema");
      let i =
          e.args.length > 0 ? this.emitExpression(e.args[0]) : "Schema.Unknown",
        r = `${Pt[e.callee.name]}(Schema.fromJsonString(${i}))`;
      if (e.args.length >= 2) {
        let s = this.emitExpression(e.args[1]);
        return `${r}(${s})`;
      }
      return r;
    }
    if (e.callee.kind === "MemberExpression" && e.callee.property.name in Pt) {
      this.effectImports.add("Schema");
      let i = this.emitExpression(e.callee.object),
        r = `${Pt[e.callee.property.name]}(Schema.fromJsonString(${i}))`;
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
      throw new w(
        `'${e.callee.name}()' is banned by the Effect style guide because it produces NaN on invalid input. Use 'Number.parse(s)' instead for total parsing returning Option<number>.`,
        e.callee.span,
      );
    if (
      (e.callee.kind === "UpperIdentifier" || e.callee.kind === "Identifier") &&
      e.callee.name === "URL" &&
      !this.emitCtx.inTryContext
    )
      throw new w(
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
        r = Dn(e.callee.object),
        s =
          e.callee.object.kind === "Identifier" ||
          e.callee.object.kind === "UpperIdentifier"
            ? e.callee.object.name
            : null;
      if (
        (s === "Number" || s === "globalThis") &&
        (i === "parseInt" || i === "parseFloat")
      )
        throw new w(
          `'${s}.${i}()' is banned by the Effect style guide because it produces NaN on invalid input. Use 'Number.parse(s)' instead for total parsing returning Option<number>.`,
          e.callee.property.span,
        );
      if (
        (s === "JSON" || s === "globalThis") &&
        i === "parse" &&
        !this.emitCtx.inTryContext
      )
        throw new w(
          "'JSON.parse()' is unsafe because it throws on malformed input. Guard it with 'js JSON.parse(...)', 'Result.try(() => JSON.parse(...))', or use 'Schema.decodeUnknown'.",
          e.callee.property.span,
        );
      if ((s === "Math" || s === "globalThis") && i === "random")
        throw new w(
          "'Math.random()' is banned by the Effect style guide because it is unmanaged and non-deterministic. Use 'Random.next' or 'Random.nextIntBetween' instead.",
          e.callee.property.span,
        );
      if (
        (e.callee.object.kind === "Identifier" ||
          e.callee.object.kind === "UpperIdentifier") &&
        e.callee.object.name === "Object" &&
        Tn.has(i)
      ) {
        let a = Tn.get(i);
        throw new w(
          `'Object.${i}()' is banned by the Effect style guide. Use ${a} instead.`,
          e.callee.property.span,
        );
      }
      if (
        !(
          r !== null &&
          (r[0] === r[0].toUpperCase() || Tt.has(r) || Ie.has(r))
        ) &&
        !this.activeDraftParams.has(r ?? "") &&
        kn.has(i)
      ) {
        let a = kn.get(i);
        if (this.isTargetNativeCategory(e.callee.object, a.category, i))
          throw ["push", "pop", "shift", "unshift", "splice"].includes(i)
            ? new w(
                `In-place mutation '.${i}()' is quarantined in FunkScript. Use '${a.replacement}(...)' or pipeline '${a.pipeline}' instead, or isolate mutable edits inside 'mut (draft) => { ... }'.`,
                e.callee.property.span,
              )
            : new w(
                `Native ${a.category} method '.${i}()' is banned by the Effect style guide. Use '${a.replacement}(...)' or pipeline '${a.pipeline}' instead.`,
                e.callee.property.span,
              );
      }
      (e.callee.object.kind === "Identifier" ||
        e.callee.object.kind === "UpperIdentifier") &&
        Ie.has(e.callee.object.name) &&
        this.effectImports.add(e.callee.object.name);
    }
    if (
      (e.callee.kind === "UpperIdentifier" || e.callee.kind === "Identifier") &&
      (e.callee.name === "Map" || e.callee.name === "WeakMap") &&
      e.args.length === 1 &&
      !this.bindings.has(e.callee.name) &&
      !this.declaredTypeNames.has(e.callee.name)
    )
      return `new ${e.callee.name}(${this.emitExpression(e.args[0])} as any)`;
    if (this.options.constructorCalls?.has(e.callee.span.end.offset))
      return `new ${this.emitExpression(e.callee)}(${e.args.map((i) => this.emitExpression(i)).join(", ")})`;
    if (
      (e.callee.kind === "UpperIdentifier" || e.callee.kind === "Identifier") &&
      Sn.has(e.callee.name) &&
      !this.bindings.has(e.callee.name) &&
      !this.declaredTypeNames.has(e.callee.name)
    )
      return `new ${e.callee.name}(${e.args.map((i) => this.emitExpression(i)).join(", ")})`;
    if (
      e.callee.kind === "MemberExpression" &&
      Sn.has(e.callee.property.name) &&
      e.callee.object.kind === "Identifier" &&
      (e.callee.object.name === "globalThis" ||
        e.callee.object.name === "window")
    )
      return `new ${this.emitExpression(e.callee)}(${e.args.map((i) => this.emitExpression(i)).join(", ")})`;
    if (
      (e.callee.kind === "UpperIdentifier" || e.callee.kind === "Identifier") &&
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
          s in de ||
          (!this.bindings.has(s) && !this.userEffectBindings.has(s))
        ) {
          let o = this.emitExpression(e.args[0]),
            a = e.args.slice(1).map((d) => this.emitExpression(d)),
            p = `__funkscriptDirectCall(${e.span.start.offset}, ${o})`;
          return `${s}(${[p, ...a].join(", ")})`;
        }
      }
      if (this.options.directCallResolutions?.has(e.span.start.offset)) {
        let s = this.options.directCallResolutions.get(e.span.start.offset);
        return (
          fr(s.module) && this.effectImports.add(s.module),
          `${`${s.module}.${s.method ?? e.callee.name}`}(${e.args.map((a) => this.emitExpression(a)).join(", ")})`
        );
      }
      e.callee.kind === "Identifier" &&
        !this.bindings.has(e.callee.name) &&
        Pe.has(e.callee.name) &&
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
    let n = new St({
        bindings: this.bindings,
        pipelineCompanions: this.options.pipelineCompanions,
        allowAmbiguousPipeline: this.options.allowAmbiguousPipeline,
        isUserBinding: (c) => this.isUserBinding(c),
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
      a = i.map((c, u) =>
        u === 0
          ? this.withEmitContext({ inPipelineStage: !1 }, () => {
              let l = this.emitExpression(c),
                m = s ? `() => (${l})` : l;
              return this.options.markPipelineSources
                ? `__funkscriptPipelineSource(${c.span.start.offset}, ${m})`
                : m;
            })
          : this.withEmitContext({ inPipelineStage: !0 }, () => {
              if (
                u === 1 &&
                s &&
                c.kind === "Identifier" &&
                [
                  "sync",
                  "suspend",
                  "promise",
                  "try",
                  "tryPromise",
                  "failSync",
                ].includes(c.name) &&
                !this.isUserBinding(c.name)
              )
                return (
                  this.effectImports.add("Effect"),
                  c.name === "try" || c.name === "tryPromise"
                    ? `(__thunk) => Effect.${c.name}(__thunk)`
                    : `Effect.${c.name}`
                );
              if (
                u === 1 &&
                s &&
                c.kind === "MemberExpression" &&
                c.object.kind === "UpperIdentifier" &&
                c.object.name === "Effect" &&
                (c.property.name === "try" || c.property.name === "tryPromise")
              )
                return (
                  this.effectImports.add("Effect"),
                  `(__thunk) => Effect.${c.property.name}(__thunk)`
                );
              if (c.kind === "MatchExpression" && c.isCatch)
                return this.emitMatchExpression(c);
              if (c.kind === "MutBlockExpression")
                return (
                  (this.needsMutative = !0),
                  `(__mutInput) => create(__mutInput, ${this.emitMutativeRecipe(c)})`
                );
              if (
                !this.isUserBinding("fromNullishOr") &&
                c.kind === "Identifier" &&
                c.name === "fromNullishOr"
              )
                return this.emitFromNullish("fromNullishOr");
              if (
                !this.isUserBinding("fromNullishOrElse") &&
                c.kind === "CallExpression" &&
                c.callee.kind === "Identifier" &&
                c.callee.name === "fromNullishOrElse"
              )
                return this.emitFromNullish("fromNullishOrElse", c.args);
              if (!this.isUserBinding("dbg")) {
                if (c.kind === "Identifier" && c.name === "dbg")
                  return this.emitDbg(void 0, !0);
                if (
                  c.kind === "CallExpression" &&
                  c.callee.kind === "Identifier" &&
                  c.callee.name === "dbg"
                )
                  return this.emitDbg(c.args, !0);
              }
              if (
                c.kind === "CallExpression" &&
                c.callee.kind === "Identifier" &&
                c.callee.name === "test" &&
                !this.isUserBinding("test")
              ) {
                if (c.args.length !== 1)
                  throw new w(
                    "The test pipeline stage expects one RegExp argument.",
                    c.span,
                  );
                let f = this.emitExpression(c.args[0]);
                return (
                  (o = "Boolean"),
                  `((re: RegExp) => (text: string) => new globalThis.RegExp(re).test(text))(${f})`
                );
              }
              if (this.options.stageResolutions?.has(c.span.start.offset)) {
                let f = this.options.stageResolutions.get(c.span.start.offset);
                if (
                  (fr(f.module) && this.effectImports.add(f.module),
                  f.module === "Effect" &&
                    (f.method === "retry" ||
                      (c.kind === "CallExpression" &&
                        c.callee.name === "retry")))
                ) {
                  let h = n.resolvePipelineStage(c, "Effect");
                  return this.emitExpression(h);
                }
                if (c.kind === "Identifier" || c.kind === "UpperIdentifier")
                  return `${f.module}.${f.method ?? c.name}`;
                if (c.kind === "CallExpression") {
                  let h = c.callee;
                  f.module === "Schema" &&
                    (f.method === "decode" ||
                      (!f.method && h.name === "decode")) &&
                    (this.needsDecodeUnknown = !0);
                  let y =
                      f.module === "Schema" &&
                      (f.method === "decode" ||
                        (!f.method && h.name === "decode"))
                        ? "decodeUnknown"
                        : (f.method ?? h.name),
                    g = `${f.module}.${y}`;
                  if (n.hasPlaceholder(c))
                    return this.withPlaceholderParam((R) => {
                      let A = c.args
                        .map((S) => this.emitExpression(S))
                        .join(", ");
                      return `(${R}) => ${g}(${A})`;
                    });
                  let E = c.args.map((R) => this.emitExpression(R)).join(", ");
                  return `${g}(${E})`;
                }
              }
              n.assertPipelineStageIsNotAmbiguous(c, o);
              let l = n.resolvePipelineStage(c, o);
              return (
                ((c.kind === "Identifier" &&
                  (c.name === "js" ||
                    c.name === "runPromise" ||
                    c.name === "runSync")) ||
                  (c.kind === "CallExpression" &&
                    c.callee.kind === "Identifier" &&
                    (c.callee.name === "runPromise" ||
                      c.callee.name === "runSync") &&
                    c.args.length === 0)) &&
                  (o = void 0),
                n.hasPlaceholder(l)
                  ? this.withPlaceholderParam((f) => {
                      let h = this.emitExpression(l),
                        y = l.kind === "RecordExpression" ? `(${h})` : h;
                      return `(${f}) => ${y}`;
                    })
                  : u === 1 && c.kind === "MatchExpression" && !c.isCatch
                    ? this.emitMatchExpression(
                        c,
                        this.getTypeNodeForExpression(i[0]),
                        i[0],
                        this.options.pipelineStageInputCompanions?.get(
                          c.span.start.offset,
                        ),
                      )
                    : this.emitExpression(l)
              );
            }),
      );
    return `pipe(
  ${(this.options.markPipelineSources
    ? a.map((c, u) =>
        u === 0
          ? c
          : `(__funkscriptPipelineValue) => __funkscriptPipelineStage(${i[u].span.start.offset}, ${c}, __funkscriptPipelineValue)`,
      )
    : a
  ).map((c) => O(c, 2)).join(`,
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
      : Nt(e);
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
        switch (o) {
          case "or":
            return 2;
          case "and":
            return 3;
          case "#=":
          case "#!":
          case "@=":
          case "@!":
            return 4;
          case "<":
          case "<=":
          case ">":
          case ">=":
            return 5;
          case "+":
          case "-":
            return 6;
          case "*":
          case "/":
          case "%":
            return 7;
          default:
            return 6;
        }
      },
      i = n(e.operator),
      r = (o, a, p) => {
        let d = this.emitExpression(o);
        if (
          (o.kind === "FunctionExpression" && (d = `(${d})`),
          p && o.kind === "BinaryExpression")
        ) {
          let c = n(o.operator);
          (c < i || (c === i && a === "right")) && (d = `(${d})`);
        }
        return d;
      },
      s = (o, a) =>
        this.options.markBooleanOperands
          ? `__funkscriptBooleanOperand(${o.span.start.offset}, ${JSON.stringify(e.operator)}, ${a})`
          : a;
    switch (e.operator) {
      case "+": {
        let o = (l) => {
            if (l.kind === "StringLiteral" || l.kind === "TemplateLiteral")
              return "string";
            if (
              l.kind === "NumberLiteral" ||
              (l.kind === "UnaryExpression" && l.operator === "-")
            )
              return "number";
            if (l.kind === "BooleanLiteral") return "boolean";
          },
          a = o(e.left),
          p = o(e.right);
        if (a && p && a !== p && (a === "string" || p === "string"))
          throw new w(
            "Cannot mix a string and a non-string with '+'. Use string interpolation for text or parse the number first.",
            e.span,
          );
        let d = r(e.left, "left", !0),
          c = r(e.right, "right", !0);
        if (this.options.guardAddition) return `__funkscriptAdd(${d}, ${c})`;
        let u = `${d} + ${c}`;
        return this.options.markNumericComparisonOperands && !(a && p)
          ? `__funkscriptNumericOperand(${e.span.start.offset}, "+", ${u})`
          : u;
      }
      case "and":
        return `${s(e.left, r(e.left, "left", !0))} && ${s(e.right, r(e.right, "right", !0))}`;
      case "or":
        return `${s(e.left, r(e.left, "left", !0))} || ${s(e.right, r(e.right, "right", !0))}`;
      case "@=":
        if (this.isPrimitive(e.left) || this.isPrimitive(e.right))
          throw new Error(
            "Reference identity operator '@=' cannot be used with primitive values; use '#=' or '#!' for value equality",
          );
        return (
          (this.needsReferenceEquality = !0),
          `referenceEquals(${r(e.left, "left", !1)}, ${r(e.right, "right", !1)})`
        );
      case "@!":
        if (this.isPrimitive(e.left) || this.isPrimitive(e.right))
          throw new Error(
            "Reference identity operator '@!' cannot be used with primitive values; use '#=' or '#!' for value equality",
          );
        return (
          (this.needsReferenceEquality = !0),
          `(!referenceEquals(${r(e.left, "left", !1)}, ${r(e.right, "right", !1)}))`
        );
      case "#=":
        return this.isPrimitive(e.left) || this.isPrimitive(e.right)
          ? `${r(e.left, "left", !0)} === ${r(e.right, "right", !0)}`
          : (this.effectImports.add("Equal"),
            `Equal.equals(${r(e.left, "left", !1)}, ${r(e.right, "right", !1)})`);
      case "#!":
        return this.isPrimitive(e.left) || this.isPrimitive(e.right)
          ? `${r(e.left, "left", !0)} !== ${r(e.right, "right", !0)}`
          : (this.effectImports.add("Equal"),
            `(!Equal.equals(${r(e.left, "left", !1)}, ${r(e.right, "right", !1)}))`);
      case "<":
      case "<=":
      case ">":
      case ">=": {
        let o = r(e.left, "left", !0),
          a = r(e.right, "right", !0);
        if (!this.options.markNumericComparisonOperands)
          return `${o} ${e.operator} ${a}`;
        let p = (d, c) =>
          `__funkscriptNumericOperand(${c}, ${JSON.stringify(e.operator)}, ${d})`;
        return `${p(o, e.left.span.start.offset)} ${e.operator} ${p(a, e.right.span.start.offset)}`;
      }
      default: {
        let o = r(e.left, "left", !0),
          a = r(e.right, "right", !0);
        return `${o} ${e.operator} ${a}`;
      }
    }
  }
  emitUnaryExpression(e) {
    let n = this.emitExpression(e.argument);
    return (
      (e.argument.kind === "BinaryExpression" ||
        (e.operator === "-" && e.argument.kind === "UnaryExpression")) &&
        (n = `(${n})`),
      `${e.operator === "not" ? "!" : "-"}${n}`
    );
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
      if (e.entries.some((a) => a.kind === "DotPathEntry")) {
        this.needsMutative = !0;
        let a = e.entries.find((c) => c.kind === "SpreadEntry"),
          p = a && "argument" in a ? this.emitExpression(a.argument) : "{}",
          d = e.entries
            .filter((c) => c.kind !== "SpreadEntry")
            .map((c) =>
              c.kind === "DotPathEntry"
                ? `  draft.${c.path.map((u) => u.name).join(".")} = ${this.emitExpression(c.value)};`
                : c.kind === "FieldEntry"
                  ? `  draft${/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(c.key.name) ? `.${c.key.name}` : `[${JSON.stringify(c.key.name)}]`} = ${this.emitExpression(c.value)};`
                  : `  draft.${c.key.name} = ${c.key.name};`,
            ).join(`
`);
        return `create(${p}, (draft) => {
${d}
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
        ]),
        s = e.entries.map((a) => {
          if (a.kind === "SpreadEntry")
            return `...${this.emitExpression(a.argument)}`;
          if (a.kind === "FieldEntry" || a.kind === "ShorthandEntry") {
            let p = a.key.name,
              d = a.kind === "FieldEntry" ? a.value : a.key,
              c;
            return (
              n && p === "try"
                ? (c = this.emitInTryContext(d))
                : (c = this.emitExpression(d)),
              this.options.forwardNullProperties?.has(d.span.start.offset)
                ? (this.effectImports.add("Option"),
                  `[${JSON.stringify(p)}]: Option.getOrNull(${c})`)
                : this.options.forwardOptionalProperties?.has(
                      d.span.start.offset,
                    )
                  ? (this.effectImports.add("Option"),
                    `...((__value: import("effect").Option.Option<any>) => Option.isSome(__value) ? { [${JSON.stringify(p)}]: __value.value } : {})(${c})`)
                  : (this.options.markCallArguments &&
                      (c = `__funkscriptCallArgument(${d.span.start.offset}, ${c})`),
                    (d.kind === "BooleanLiteral" ||
                      ((d.kind === "StringLiteral" ||
                        d.kind === "NumberLiteral") &&
                        r.has(p))) &&
                      !this.emitCtx.contextualRecord &&
                      (c = `${c} as const`),
                    a.kind === "ShorthandEntry" &&
                    !this.options.markCallArguments
                      ? p
                      : `${V(p)}: ${c}`)
            );
          }
          return "";
        });
      return s.some((a) =>
        a.includes(`
`),
      )
        ? `{
${s.map((a) => `  ${O(a, 2)}`).join(`,
`)}
}`
        : `{ ${s.join(", ")} }`;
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
          contextualRecord: !1,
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
                  let E = l.typeAnnotation;
                  E?.kind === "TypeReferenceNode" &&
                    (E = this.getRecordTypeNode(E.name.name));
                  let R =
                    E?.kind === "RecordTypeNode"
                      ? ke(E, (A) => this.getRecordTypeNode(A))
                      : void 0;
                  q(l.name, R) && (h = `$funkscriptParam${m}`);
                }
                let y = "";
                l.typeAnnotation &&
                  (y = `: ${this.emitTypeNode(l.typeAnnotation)}`);
                let g = l.defaultValue
                  ? ` = ${this.emitExpression(l.defaultValue)}`
                  : "";
                return `${f}${h}${y}${g}`;
              })
              .join(", "),
            o = this.emitTypeParameters(e.typeParams, !0),
            a = e.returnType ? `: ${this.emitTypeNode(e.returnType)}` : "",
            p = new Map(),
            d = [];
          if (
            (e.params.forEach((l, m) => {
              if (l.name.kind === "RecordPattern") {
                let A = l.typeAnnotation;
                A?.kind === "TypeReferenceNode" &&
                  (A = this.getRecordTypeNode(A.name.name));
                let S =
                  A?.kind === "RecordTypeNode"
                    ? ke(A, ($) => this.getRecordTypeNode($))
                    : void 0;
                q(l.name, S) &&
                  d.push(
                    ...Le({
                      pat: l.name,
                      basePath: `$funkscriptParam${m}`,
                      fieldsMap: S,
                      emitBindingTarget: ($) => this.emitBindingTarget($),
                      addEffectImport: ($) => this.effectImports.add($),
                      indent: "  ",
                      onRecordBinding: ($, v) => {
                        p.set($, v);
                      },
                    }),
                  );
                return;
              }
              if (l.name.kind !== "Identifier") return;
              let f = l.name.name,
                h = l.typeAnnotation;
              if (this.isHtmlPropsType(h)) {
                p.set(f, void 0);
                return;
              }
              let y =
                h?.kind === "TypeReferenceNode"
                  ? this.getRecordTypeNode(h.name.name)
                  : h;
              if (
                ((y ??= this.propsRecordType(h)), y?.kind !== "RecordTypeNode")
              ) {
                p.set(f, void 0);
                return;
              }
              let g = y.fields,
                E = (A) => {
                  if (A.kind !== "RecordTypeNode") return;
                  let S = new Map();
                  for (let $ of A.fields) {
                    let v = E($.typeAnnotation);
                    S.set($.name.name, { optional: !!$.optional, fields: v });
                  }
                  return [...S.values()].some(($) => $.optional || $.fields)
                    ? S
                    : void 0;
                };
              if (
                !g.some(
                  (A) => A.optional || A.defaultValue || E(A.typeAnnotation),
                )
              ) {
                p.set(f, void 0);
                return;
              }
              let R = new Map();
              (g.forEach((A) => {
                let S = A.defaultValue ? `${f}$${A.name.name}` : void 0;
                if (A.defaultValue) {
                  let v = new Set(this.collectBindingNames(e.params[m].name)),
                    P = new Set(
                      e.params
                        .slice(m + 1)
                        .flatMap((L) => this.collectBindingNames(L.name)),
                    );
                  (this.validateRecordDefault(A.defaultValue, v, P),
                    (this.needsWithDefault = !0),
                    d.push(
                      `  const ${S} = withDefault(${f}.${A.name.name}, ${this.emitExpression(A.defaultValue)});`,
                    ));
                }
                let $ = E(A.typeAnnotation);
                R.set(A.name.name, {
                  optional: !!A.optional,
                  defaultBinding: S,
                  fields: $,
                });
              }),
                p.set(f, R));
            }),
            e.body.kind === "BlockStatement")
          ) {
            for (let l of e.body.statements)
              if (!(
                l.kind !== "BindingDeclaration" ||
                l.isMut ||
                l.isJs ||
                !("name" in l.id) ||
                p.has(l.id.name)
              )) {
                if (l.init.kind === "Identifier") {
                  let m = p.get(l.init.name);
                  if (!m || [...m.values()].some((f) => f.defaultBinding))
                    continue;
                  p.set(l.id.name, m);
                } else if (l.init.kind === "RecordExpression") {
                  let m = new Map(),
                    f = !1;
                  for (let h of l.init.entries)
                    if (h.kind === "SpreadEntry") {
                      if (h.argument.kind === "Identifier") {
                        let y = p.get(h.argument.name);
                        if (y)
                          for (let [g, E] of y)
                            (E.optional && (f = !0),
                              m.set(g, {
                                optional: E.optional,
                                defaultBinding: void 0,
                                fields: E.fields,
                              }));
                      }
                    } else if (
                      h.kind === "FieldEntry" ||
                      h.kind === "ShorthandEntry"
                    ) {
                      let y = h.key.name;
                      y &&
                        m.set(y, {
                          optional: !1,
                          defaultBinding: void 0,
                          fields: void 0,
                        });
                    }
                  f && p.set(l.id.name, m);
                }
              }
          }
          let c = [],
            u = [];
          for (let l of e.params) {
            if (l.name.kind === "RecordPattern") {
              let m = l.typeAnnotation;
              m?.kind === "TypeReferenceNode" &&
                (m = this.getRecordTypeNode(m.name.name));
              let f =
                m?.kind === "RecordTypeNode"
                  ? ke(m, (h) => this.getRecordTypeNode(h))
                  : void 0;
              if (q(l.name, f)) {
                let h = (y, g, E, R = !1) => {
                  for (let A of y.fields) {
                    if (A.isRest) {
                      (c.push([A.key.name, R]), u.push([A.key.name, void 0]));
                      continue;
                    }
                    let S = g?.get(A.key.name),
                      $ = R || S?.optional === !0,
                      v =
                        E?.kind === "RecordTypeNode"
                          ? E.fields.find((P) => P.name.name === A.key.name)
                              ?.typeAnnotation
                          : void 0;
                    if (A.pattern?.kind === "RecordPattern") {
                      let P = v;
                      (P?.kind === "TypeReferenceNode" &&
                        (P = this.getRecordTypeNode(P.name.name)),
                        h(A.pattern, S?.fields, P, $));
                    } else if (A.pattern?.kind === "ArrayPattern") {
                      let P =
                        v?.kind === "ArrayTypeNode" ? v.elementType : void 0;
                      for (let L of A.pattern.elements)
                        for (let z of this.collectBindingNames(L))
                          (c.push([z, $]), u.push([z, P]));
                    } else {
                      let P =
                        A.pattern?.kind === "VariablePattern"
                          ? A.pattern.name.name
                          : A.key.name;
                      (c.push([P, $]), u.push([P, v]));
                    }
                  }
                };
                h(l.name, f, m);
                continue;
              }
            }
            for (let m of this.collectBindingNames(l.name))
              (c.push([m, !1]), u.push([m, l.typeAnnotation]));
          }
          (this.parameterScopes.push(new Map(c)),
            this.variableTypeScopes.push(new Map(u)),
            this.recordScopes.push(p),
            this.localBindingScopes.push(
              ze(e.body.kind === "BlockStatement" ? e.body.statements : []),
            ));
          try {
            if (e.isTailrec)
              return `${o}(${s})${a} => {
${Fi(this, e)}
}`;
            if (n && (e.params.some((m) => m.defaultValue) || d.length > 0)) {
              let m = this.emitFunctionBody(e.body),
                f = d.length
                  ? `${d.join(`
`)}
`
                  : "";
              return `${o}(${s})${a} => {
${f}  return Effect.fn(${JSON.stringify(n)})(() => {
  ${O(m, 2)}
  })();
}`;
            }
            let l;
            if (e.body.kind === "BlockStatement" || d.length) {
              let m = this.emitFunctionBody(e.body);
              l = `${o}(${s})${a} => {
${[...d, m].filter(Boolean).join(`
`)}
}`;
            } else l = `${o}(${s})${a} => ${this.emitArrowExpression(e.body)}`;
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
      let i = e.statements.map((o) => O(`  ${this.emitStatement(o)}`, 2)).join(`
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
    return O(this.emitExpression(e), 2);
  }
  emitArrowExpression(e) {
    return ur(this, e);
  }
  emitIndexTarget(e) {
    return Rt(this, e);
  }
  emitStatement(e) {
    return vn(this, e);
  }
  emitWhenStatement(e, n = !1) {
    return At(this, e, n);
  }
  emitMatchExpression(e, n, i, r) {
    return new Et({
      emitExpression: (s) => this.emitExpression(s),
      emitFunctionBody: (s) => this.emitFunctionBody(s),
      emitArrowExpression: (s) => this.emitArrowExpression(s),
      emitBindingTarget: (s) => this.emitBindingTarget(s),
      emitStringLiteral: (s) => this.emitStringLiteral(s),
      recordField: (s) => this.recordField(s),
      recordFields: (s) => this.recordFields(s),
      getRecordTypeNode: (s) => this.getRecordTypeNode(s),
      getVariantFields: (s) => this.variantFields.get(s),
      isTaggedUnionVariant: (s, o) =>
        this.taggedUnionVariants.get(s)?.has(o) ?? !1,
      recordContracts: this.recordContracts,
      isOptionalParameter: (s) => this.isOptionalParameter(s),
      isOptionalValue: (s) => this.isOptionalValue(s),
      addEffectImport: (s) => this.addEffectImport(s),
      getTypeNodeForExpression: (s) => this.getTypeNodeForExpression(s),
      emitTaggedMatch: (s, o, a, p) =>
        Mi(
          {
            taggedUnionVariants: this.taggedUnionVariants,
            taggedUnionParameters: this.taggedUnionParameters,
            localBindingScopes: this.localBindingScopes,
            importedTaggedUnionNames: this.importedTaggedUnionNames,
            getTypeNodeForExpression: (d) => this.getTypeNodeForExpression(d),
            parameterScopes: this.parameterScopes,
            bindings: this.bindings,
            importedTaggedFactories: this.importedTaggedFactories,
            collectBindingNames: (d) => this.collectBindingNames(d),
            emitExpression: (d) => this.emitExpression(d),
            emitTypeParameters: (d, c) => this.emitTypeParameters(d, c),
          },
          s,
          o,
          a,
          p,
        ),
      requireTsPattern: () => {
        this.needsTsPattern = !0;
      },
      enterOptionalPayload: (s, o, a, p) => {
        (this.recordScopes.push(new Map([[s, o]])),
          this.parameterScopes.push(new Map([[s, !1]])),
          this.variableTypeScopes.push(new Map([[s, p]])));
      },
      leaveOptionalPayload: () => {
        (this.variableTypeScopes.pop(),
          this.parameterScopes.pop(),
          this.recordScopes.pop());
      },
      enterOptionalRecordPattern: (s, o, a, p) => {
        let d = new Map(),
          c = new Map(),
          u = new Map(),
          l;
        if (p?.kind === "RecordTypeNode") l = p.fields;
        else if (p?.kind === "TypeReferenceNode") {
          let f =
            this.getRecordTypeNode(p.name.name) ??
            this.recordContracts.get(p.name.name);
          f?.kind === "RecordTypeNode" && (l = f.fields);
        }
        let m = (f, h, y) => {
          for (let g of f.fields) {
            if (g.isRest) {
              c.set(g.key.name, !1);
              continue;
            }
            if (g.pattern?.kind === "WildcardPattern") continue;
            let E = h?.get(g.key.name),
              R = E?.optional === !0,
              A = y?.find((S) => S.name.name === g.key.name)?.typeAnnotation;
            if (g.pattern?.kind === "RecordPattern") {
              let S;
              if (A?.kind === "RecordTypeNode") S = A.fields;
              else if (A?.kind === "TypeReferenceNode") {
                let $ =
                  this.getRecordTypeNode(A.name.name) ??
                  this.recordContracts.get(A.name.name);
                $?.kind === "RecordTypeNode" && (S = $.fields);
              }
              m(g.pattern, E?.fields, S);
            } else {
              let S =
                g.pattern?.kind === "VariablePattern"
                  ? g.pattern.name.name
                  : g.key.name;
              (c.set(S, R),
                E?.fields && d.set(S, E.fields),
                A &&
                  (R
                    ? u.set(S, {
                        kind: "TypeReferenceNode",
                        name: {
                          kind: "Identifier",
                          name: "Option",
                          span: g.span,
                        },
                        typeArgs: [A],
                        span: g.span,
                      })
                    : u.set(S, A)));
            }
          }
        };
        (m(s, o, l),
          this.recordScopes.push(d),
          this.parameterScopes.push(c),
          this.variableTypeScopes.push(u));
      },
      leaveOptionalRecordPattern: () => {
        (this.variableTypeScopes.pop(),
          this.parameterScopes.pop(),
          this.recordScopes.pop());
      },
    }).emitMatchExpression(e, n, i, r);
  }
  emitEffectBlockExpression(e) {
    this.localBindingScopes.push(ze(e.body));
    try {
      return Cn(this, e);
    } finally {
      this.localBindingScopes.pop();
    }
  }
  emitParBlockExpression(e) {
    return wn(this, e);
  }
  emitEffectCall(e) {
    return Ce(this, e);
  }
  emitTypeParameters(e, n = !1) {
    return nr(this, e, n);
  }
  emitTypeNode(e) {
    return ir(this, e);
  }
  emitJsxElement(e) {
    return hn(this, e);
  }
  emitJsxSelfClosingElement(e) {
    return gn(this, e);
  }
  emitJsxTagName(e) {
    return Ke(e);
  }
  emitJsxAttribute(e) {
    return ht(this, e);
  }
  emitJsxExpressionContainer(e) {
    return ln(this, e);
  }
  emitJsxText(e) {
    return fn(e);
  }
  emitJsxChild(e) {
    return mn(this, e);
  }
};
function mr() {
  throw new Error(
    "Pipeline style conversion is not supported in the browser playground.",
  );
}
var vt = class {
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
    let p = s + this.context.getIndentSize(),
      d = n.map((f) => this.formatJsxAttribute(f, p));
    if (!(
      r > i ||
      d.some((f) =>
        f.includes(`
`),
      )
    ))
      return o ? `<${e} ${d.join(" ")} />` : `<${e} ${d.join(" ")}>`;
    let u = this.context.spaces(p),
      l = this.context.spaces(s),
      m = d.map((f) => `${u}${f}`).join(`
`);
    return `<${e}
${m}
${l}${a}`;
  }
  formatJsxSelfClosingElement(e, n = 0) {
    let i = me(e.name);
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
    let i = me(e.openingElement.name),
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
    let d = this.context.spaces(o),
      c = this.context.spaces(n),
      u = [],
      l = "",
      m = () => {
        l.length > 0 && (u.push(`${d}${l}`), (l = ""));
      };
    for (let f = 0; f < a.length; f++) {
      let h = a[f];
      if (f === 0) {
        l = h.text;
        continue;
      }
      let y = a[f - 1],
        g = this.getJsxChildLineGap(y.node, h.node);
      g === 0 &&
      !y.text.includes(`
`) &&
      !h.text.includes(`
`)
        ? (l += h.text)
        : (m(), g > 1 && u.push(""), (l = h.text));
    }
    return (
      m(),
      `${r}
${u.join(`
`)}
${c}${s}`
    );
  }
};
var hr = {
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
  On = Object.fromEntries(
    Object.entries(hr).map(([t, e]) => [t, e.precedence]),
  ),
  gr = Object.fromEntries(
    Object.entries(hr).map(([t, e]) => [t, e.associativity]),
  );
function wt(t, e) {
  let n = [],
    i = !1,
    r = !1,
    s = !1,
    o = 1,
    a = 1,
    p = !1,
    d = [];
  for (let c = 0; c < t.length; c++) {
    let u = e?.get(c);
    if (u !== void 0) {
      ((a += u - c), (c = u - 1), (p = !0));
      continue;
    }
    let l = t[c];
    if (
      l ===
      `
`
    ) {
      (o++, (a = 1), (p = !1));
      continue;
    }
    if (i) {
      (s
        ? (s = !1)
        : l === "\\"
          ? (s = !0)
          : l === '"'
            ? ((i = !1),
              d.length > 0 && d[d.length - 1] === "string" && d.pop())
            : l === "{" && (d.push("interpolation"), (i = !1)),
        a++);
      continue;
    }
    if (r) {
      (s
        ? (s = !1)
        : l === "\\"
          ? (s = !0)
          : l === "`"
            ? ((r = !1),
              d.length > 0 && d[d.length - 1] === "template" && d.pop())
            : l === "$" && t[c + 1] === "{"
              ? (d.push("template_interpolation"), (r = !1), c++, a++)
              : l === "{" && (d.push("template_interpolation"), (r = !1)),
        a++);
      continue;
    }
    if (l === '"') {
      ((i = !0), d.push("string"), (p = !0), a++);
      continue;
    }
    if (l === "`") {
      ((r = !0), d.push("template"), (p = !0), a++);
      continue;
    }
    if (l === "{") {
      (d.push("brace"), (p = !0), a++);
      continue;
    }
    if (l === "}" && d.length > 0) {
      let m = d[d.length - 1];
      if (m === "brace") {
        (d.pop(), (p = !0), a++);
        continue;
      }
      if (m === "interpolation") {
        (d.pop(), (i = !0), a++);
        continue;
      }
      if (m === "template_interpolation") {
        (d.pop(), (r = !0), a++);
        continue;
      }
    }
    if (l === "/" && t[c + 1] === "/") {
      let m = c;
      for (
        ;
        m < t.length &&
        t[m] !==
          `
` &&
        t[m] !== "\r";
      )
        m++;
      let f = t.slice(c, m).trimEnd(),
        h = f;
      if (f.startsWith("//")) {
        let y = f.slice(2);
        y.length > 0 && !y.startsWith(" ") && (h = "// " + y);
      }
      (n.push({ text: h, line: o, col: a, isTrailing: p }),
        (a += m - c),
        (c = m - 1));
      continue;
    }
    (l !== " " && l !== "	" && l !== "\r" && (p = !0), a++);
  }
  return n;
}
var Ct = class {
  constructor(e, n) {
    this.ast = e;
    this.attachComments(n);
  }
  ast;
  leadingComments = new Map();
  trailingComments = new Map();
  eofComments = [];
  attachComments(e) {
    let n = new Map(),
      i = [],
      r = [];
    Re(this.ast, (s) => {
      if (
        (s.kind === "RegexLiteral" &&
          n.set(s.span.start.offset, s.span.end.offset),
        s.kind === "TsEscapeDeclaration" ||
          s.kind === "TsEscapeExpression" ||
          s.kind === "TsEscapeTypeNode" ||
          s.kind === "AsDeclaration")
      )
        return (r.push({ start: s.span.start.line, end: s.span.end.line }), !1);
      s.kind === "ImportDeclaration" &&
        s.span.end.line > s.span.start.line &&
        r.push({ start: s.span.start.line, end: s.span.end.line - 1 });
    });
    for (let s of wt(e, n))
      r.some((o) => s.line >= o.start && s.line <= o.end) ||
        (s.isTrailing ? this.trailingComments.set(s.line, s) : i.push(s));
    for (let s of i) {
      let o = this.findCommentTarget(this.ast, s.line);
      if (o) {
        let a = this.leadingComments.get(o);
        (a || ((a = []), this.leadingComments.set(o, a)), a.push(s));
      } else this.eofComments.push(s);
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
var Bn = new Set([...Object.keys(Ne), ...Object.keys(Ge)]),
  Fn = class {
    constructor(e, n, i) {
      this.source = e;
      this.ast = n;
      ((this.indentSize = i?.indentSize ?? 2),
        (this.lineWidth = i?.lineWidth ?? 100));
      let r = new Ct(n, e);
      ((this.leadingComments = r.leadingComments),
        (this.trailingComments = r.trailingComments),
        (this.eofComments = r.eofComments),
        (this.jsxFormatter = new vt(this)));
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
      for (let p = 0; p < i.length; p++) {
        let d = i[p];
        (p > 0 && d.line - i[p - 1].line > 1 && r.push(""),
          r.push(`${n}${d.text}`));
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
          p = `${s}${o}${a}`;
        e.push(p);
      }
      let n = "";
      for (let i = 0; i < e.length; i++)
        if (((n += e[i]), i < e.length - 1)) {
          let r = this.ast.body[i],
            s = this.ast.body[i + 1],
            o = r.kind === "ExportDeclaration" ? r.declaration : r,
            a = s.kind === "ExportDeclaration" ? s.declaration : s,
            p =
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
            d =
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
          p || d || s.span.start.line - r.span.end.line > 1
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
          return ft(e, `"${this.escapeStringPart(i)}"`).slice(0, -1);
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
        o = lt(e, s).slice(0, -1),
        a = wt(n);
      if (a.length === 0) return o;
      let p = o.indexOf("{"),
        d = o.indexOf("}", p);
      if (p < 0 || d < 0) return n;
      let c = [o.slice(0, p + 1)],
        u = this.spaces(this.indentSize),
        l = 0,
        m = (h) => ({
          line: h.line + e.span.start.line - 1,
          column: h.line === 1 ? h.col + e.span.start.column - 1 : h.col,
        }),
        f = (h, y, g) => {
          let E = m(h);
          return E.line < y || (E.line === y && E.column < g);
        };
      for (let h of e.specifiers) {
        for (
          ;
          l < a.length && f(a[l], h.span.start.line, h.span.start.column);
        ) {
          let R = a[l++];
          R.isTrailing && m(R).line === e.span.start.line
            ? (c[0] += `  ${R.text}`)
            : c.push(`${u}${R.text}`);
        }
        let y = h.imported.name,
          g = h.local.name === y ? "" : ` as ${h.local.name}`,
          E = `${u}${h.isTypeOnly ? "type " : ""}${y}${g},`;
        (l < a.length &&
          a[l].isTrailing &&
          m(a[l]).line === h.span.end.line &&
          (E += `  ${a[l++].text}`),
          c.push(E));
      }
      for (; l < a.length;) c.push(`${u}${a[l++].text}`);
      return (
        c.push(o.slice(d)),
        c.join(`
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
    p = this.getTrailingComment(o.span.end.line),
    d = o.refinement
      ? ` |> ${this.formatExpression(o.refinement, n + this.indentSize)}`
      : "",
    c = o.defaultValue
      ? ` = ${this.formatExpression(o.defaultValue, n + this.indentSize)}`
      : "";
  return `${a}${i}${o.name.name}: ${this.formatType(o.typeAnnotation, n + this.indentSize)}${d}${c}${p}`;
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
    p =
      s.fields.length > 0
        ? `(${s.fields.map((d) => `${d.name.name}: ${this.formatType(d.typeAnnotation)}`).join(", ")})`
        : "";
  return `${o}${i}| ${s.name.name}${p}${a}`;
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
          p = a && a.kind === "StringRawPart" ? a.value : "";
        i = ` "${this.escapeStringPart(p)}"`;
      }
      let r = this.formatTypeParameters(e.typeParams),
        s = this.spaces(n + this.indentSize),
        o = e.members.map((a) => {
          let p = this.formatLeadingComments(a, s),
            d = this.getTrailingComment(a.span.end.line);
          return `${p}${s}${a.name.name}: ${this.formatType(a.typeAnnotation)}${d}`;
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
        r = e.isMut
          ? "mut "
          : e.init.kind === "FunctionExpression" && e.init.isTailrec
            ? "tailrec "
            : "",
        s = e.typeAnnotation ? `: ${this.formatType(e.typeAnnotation)}` : "",
        o =
          e.id.kind === "Identifier" || e.id.kind === "UpperIdentifier"
            ? e.id.name
            : this.formatPattern(e.id),
        a = `${i}${r}${o}${s} =`,
        p = this.formatBindingInit(e, n);
      return `${a}${p}`;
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
          d =
            i.params.length === 0 &&
            !i.returnType &&
            i.span &&
            this.source.slice(i.span.start.offset, i.span.start.offset + 2) ===
              "=>"
              ? " =>"
              : ` ${s}(${o})${a} =>`;
        if (i.body.kind === "BlockStatement") {
          let l = this.formatBlockStatement(i.body, n + this.indentSize);
          return `${d}
${l}`;
        }
        let c = this.tryFormatExpandedPipeline(i.body, n);
        if (c !== null)
          return `${d}
${this.spaces(n + this.indentSize)}${c}`;
        let u = this.formatExpression(i.body, n);
        return `${d} ${u}`;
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
        let p = i.steps
          .map(
            (d) =>
              `${d.deferred ? "|>>" : "|>"} ${this.formatExpression(d.expr, n)}`,
          )
          .join(" ");
        return `${s} ${p}`;
      }
      let o = this.spaces(n),
        a = i.steps.map((p) => {
          let d = p.deferred ? "|>>" : "|>",
            c = this.getTrailingComment(p.expr.span.end.line);
          return `${o}${d} ${this.formatExpression(p.expr, n)}${c}`;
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
          p = this.formatLeadingComments(o, n),
          d = a ? this.getTrailingComment(a.end.line) : "";
        if ((r.push(`${p}${n}${i(o, s)}${d}`), s < e.length - 1)) {
          let c = e[s + 1],
            u = "span" in c ? c.span : void 0;
          u && a && u.start.line - a.end.line > 1 && r.push("");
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
        p = e.finalExpression
          ? [...e.statements, e.finalExpression]
          : e.statements;
      return (
        r.push(
          ...this.formatCommentedList(p, s, (d, c) => {
            if (c >= e.statements.length)
              return this.formatExpression(e.finalExpression, n);
            let u = e.statements[c];
            return a && u.kind === "ReturnStatement"
              ? this.formatExpression(u.argument, n)
              : this.formatStatement(u, n);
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
        o = this.formatCommentedList(s, r, (p, d) =>
          d < e.body.length
            ? this.formatEffectStatement(e.body[d], i)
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
        o = this.formatCommentedList(s, r, (p, d) =>
          d < e.body.length
            ? this.formatEffectStatement(e.body[d], i)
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
          p = e.arms.map((d) => this.formatMatchArmInline(d)).join(" ");
        return `${i}${a} ${p}`;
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
        let p = n + this.indentSize * 2,
          d = this.formatBlockStatement(e.body, p);
        return `${r}${i}| ${o}${a} =>
${d}${s}`;
      } else {
        if (e.body.kind === "PipelineExpression") {
          let d = n + this.indentSize,
            c = this.formatExpression(e.body, d);
          if (
            c.includes(`
`)
          )
            return `${r}${i}| ${o}${a} =>
${this.spaces(d)}${c}${s}`;
        }
        let p = this.formatExpression(e.body, n);
        return `${r}${i}| ${o}${a} => ${p}${s}`;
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
          return `${Bn.has(e.key.name) ? `"${e.key.name}"` : e.key.name}: ${this.formatExpression(e.value, n)}`;
        case "DotPathEntry":
          return `${e.path.map((i) => i.name).join(".")}: ${this.formatExpression(e.value, n)}`;
        case "ShorthandEntry":
          return e.key.name;
      }
    }
    formatArrayExpression(e, n = 0) {
      if (e.elements.length === 0) return "[]";
      let i =
          e.elements.some((p) => p.span.end.line > p.span.start.line) ||
          (e.elements.length > 0 &&
            e.elements[0].span.start.line > e.span.start.line),
        r = e.elements.map((p) => this.formatExpression(p, n)).join(", ");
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
${e.elements.map((p) => `${s}${this.formatExpression(p, n + this.indentSize)}`)
  .join(`,
`)}
${o}]`;
    }
    formatBinaryExpression(e, n = 0, i, r) {
      let s = On[e.operator] ?? 0,
        o = i ? (On[i] ?? 0) : 0,
        a = !1;
      if (i) {
        if (s < o) a = !0;
        else if (s === o) {
          let m = gr[i] ?? "left";
          ((m === "left" && r) || (m === "right" && !r)) && (a = !0);
        }
      }
      let p = this.formatBinaryOperand(e.left, n, e.operator, !1),
        d = this.formatBinaryOperand(e.right, n, e.operator, !0),
        c = `${p} ${e.operator} ${d}`,
        u = e.operator === "and" || e.operator === "or",
        l = e.left.span.end.line < e.right.span.start.line;
      if (u && l) {
        let m = `${p}
${this.spaces(n)}${e.operator} ${d}`;
        return a ? `(${m})` : m;
      }
      return a ? `(${c})` : c;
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
          p =
            a.split(`
`)[0] ?? "",
          d =
            a.endsWith("}") && p.includes("{")
              ? ")"
              : `
${this.spaces(n)})`;
        if (e.args.length === 1) return `${i}(${a}${d}`;
        let c = e.args
          .slice(0, -1)
          .map((u) => this.formatExpression(u, n))
          .join(", ");
        return `${i}(${c}, ${a}${d}`;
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
        case "RegexLiteral":
          return e.raw;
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
          .map((p) => {
            let d = p.isRest ? "..." : "",
              c = p.typeAnnotation
                ? `: ${this.formatType(p.typeAnnotation)}`
                : "",
              u = p.defaultValue
                ? ` = ${this.formatExpression(p.defaultValue, n)}`
                : "";
            return `${d}${this.formatBindingTarget(p.name)}${c}${u}`;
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
          let d = e.body.statements[0],
            c =
              d?.kind === "ReturnStatement"
                ? d.argument
                : d?.kind === "ExpressionStatement"
                  ? d.expression
                  : null;
          if (c) return this.formatPrefixedRhs(a, c, n);
        } else if (e.body.statements.length === 0 && e.body.finalExpression) {
          let d = this.tryFormatExpandedPipeline(e.body.finalExpression, n);
          if (d !== null)
            return `${a}
${this.spaces(n + this.indentSize)}${d}`;
          if (!(
            this.source.length === 0 ||
            this.source[e.body.span?.start.offset ?? -1] === "{"
          )) {
            let u = this.formatBlockStatement(e.body, n + this.indentSize);
            return `${a}
${u}`;
          }
        }
        let p = this.formatBlockStatement(e.body, n + this.indentSize);
        return this.source.length === 0
          ? p
            ? `${a} {
${p}
${this.spaces(n)}}`
            : `${a} {}`
          : `${a}
${p}`;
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
                (d) =>
                  `${Bn.has(d.name.name) ? `"${d.name.name}"` : d.name.name}: ${this.formatType(d.typeAnnotation, n)}${d.defaultValue ? ` = ${this.formatExpression(d.defaultValue, n)}` : ""}`,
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
${e.fields.map((d) => {
  let c = Bn.has(d.name.name) ? `"${d.name.name}"` : d.name.name;
  return `${o}${c}: ${this.formatType(d.typeAnnotation, n + this.indentSize)}${d.defaultValue ? ` = ${this.formatExpression(d.defaultValue, n + this.indentSize)}` : ""}`;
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
function yr(t, e) {
  let n = e?.filename ?? "<anonymous>",
    i = t;
  try {
    i = mr(t, n, e?.pipelineStyle ?? "bare").text;
  } catch {}
  let s = new De(i, n).tokenize(),
    a = new Be(s, n).parse();
  return new Fn(i, a, e).format();
}
var Tp = "0.2.31";
function Er(t, e, n) {
  if (t instanceof j)
    return {
      phase: "lex",
      message: t.rawMessage ?? t.message,
      line: t.span?.start.line,
      column: t.span?.start.column,
      formatted: t.format(e, { highlightCode: !1 }),
    };
  if (t instanceof N)
    return {
      phase: "parse",
      message: t.rawMessage ?? t.message,
      line: t.span?.start.line,
      column: t.span?.start.column,
      formatted: t.format(e, { highlightCode: !1 }),
    };
  if (t instanceof w)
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
function Sp(t, e = {}) {
  let n = e.filename ?? (e.jsx ? "playground.funx" : "playground.fun"),
    i = "lex";
  try {
    let s = new De(t, n).tokenize();
    i = "parse";
    let a = new Be(s, n, t).parse();
    i = "emit";
    let d = new It(a, void 0, {
        modularEffectImports: e.modularEffectImports ?? !1,
        guardAddition: e.guardAddition ?? !1,
      }).emit(),
      c = n.endsWith(".funx") ? ".tsx" : ".ts";
    return { ok: !0, typescript: d, targetExtension: c, ast: a, tokens: s };
  } catch (r) {
    return { ok: !1, error: Er(r, t, i) };
  }
}
function $p(t, e = {}) {
  let n = e.filename ?? (e.jsx ? "playground.funx" : "playground.fun");
  try {
    return { ok: !0, formatted: yr(t, { filename: n }) };
  } catch (i) {
    return { ok: !1, error: Er(i, t, "parse") };
  }
}
export {
  Tp as FUNKSCRIPT_VERSION,
  Sp as compileFunkScript,
  $p as formatFunkScript,
};
