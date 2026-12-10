(function(root){'use strict';
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let k = 0; k < 8; k++) i = (i & 1) ? (0xedb88320 ^ (i >>> 1)) : (i >>> 1);
  return i >>> 0;
});
const crc32 = (data) => {
  let crc = 0xffffffff;
  for (const b of data) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

function makeZip(entries) {
  const enc = new TextEncoder();
  const locals = [], central = [];
  let offset = 0, centralLength = 0;
  for (const { name, bytes } of entries) {
    const path = enc.encode(name), data = bytes, crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(12, 33, true); // DOS date: 1980-01-01
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, path.length, true);
    locals.push(local.buffer, path, data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(14, 33, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, path.length, true);
    cd.setUint32(42, offset, true);
    central.push(cd.buffer, path);
    centralLength += 46 + path.length;
    offset += 30 + path.length + data.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralLength, true);
  end.setUint32(16, offset, true);
  return new Blob([...locals, ...central, end.buffer], { type: "application/zip" });
}
if(typeof module==='object'&&module.exports)module.exports={makeZip};else root.SketchZip={makeZip};
})(globalThis);
