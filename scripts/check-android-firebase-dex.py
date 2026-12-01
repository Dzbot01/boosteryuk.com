#!/usr/bin/env python3
"""Pastikan kelas DataStore yang dipakai Firebase benar-benar didefinisikan di APK.

Mencari string saja tidak cukup: referensi kelas yang hilang juga muncul di DEX.
"""
import struct
import sys
import zipfile

TARGET = 'Landroidx/datastore/preferences/PreferenceDataStoreDelegateKt;'


def read_u32(data, offset):
    return struct.unpack_from('<I', data, offset)[0]


def defines_target(data):
    if data[:4] != b'dex\n':
        raise ValueError('Format DEX tidak dikenal')
    string_offset = read_u32(data, 60)
    type_offset = read_u32(data, 68)
    class_count, class_offset = read_u32(data, 96), read_u32(data, 100)
    for i in range(class_count):
        type_index = read_u32(data, class_offset + i * 32)
        string_index = read_u32(data, type_offset + type_index * 4)
        offset = read_u32(data, string_offset + string_index * 4)
        while data[offset] & 0x80:
            offset += 1
        offset += 1  # Panjang string ULEB128
        end = data.index(b'\0', offset)
        if data[offset:end] == TARGET.encode('ascii'):
            return True
    return False


def main(apk):
    with zipfile.ZipFile(apk) as archive:
        dexes = [name for name in archive.namelist() if name.startswith('classes') and name.endswith('.dex') and '/' not in name]
        if not dexes:
            raise ValueError('APK tidak memiliki classes.dex')
        if not any(defines_target(archive.read(name)) for name in dexes):
            raise ValueError(f'Kelas Firebase DataStore tidak ada di APK: {TARGET}')
    print('PASS: kelas Firebase DataStore didefinisikan di APK.')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Penggunaan: python3 scripts/check-android-firebase-dex.py path/app.apk')
    try:
        main(sys.argv[1])
    except (OSError, ValueError, IndexError, struct.error, zipfile.BadZipFile) as error:
        sys.exit(str(error))
