<?php
require __DIR__.'/../php-api/v1pedia_lib.php';
require __DIR__.'/../php-api/order_status_lib.php';
function check($condition, $description) { if (!$condition) { fwrite(STDERR, "FAIL: $description\n"); exit(1); } }
$service = ['id'=>123, 'type'=>'Default', 'category_name'=>'Mobile Legend Squad Verified', 'service_name'=>'Squad', 'price'=>50000, 'rate'=>1000, 'min'=>100, 'max'=>200000, 'refill'=>true, 'cancel'=>true, 'description'=>'Instant'];
$other = $service; $other['id']=456; $other['category_name']='Instagram Followers';
$wrong = $service; $wrong['id']=789; $wrong['category_name']='Mobile Legend Squad Verified Other';
$custom = $service; $custom['id']=321; $custom['type']='Custom Comments';
$missing = $service; $missing['id']=111; $missing['rate']=0;
$oldSpelling = $service; $oldSpelling['id']=112; $oldSpelling['category_name']='Mobile Legend Squad Verifed';
$plural = $service; $plural['id']=113; $plural['category_name']='Mobile Legends Squad Verified';
$rows = v1_normalize_catalogue([$service, $other, $wrong, $custom, $missing, $oldSpelling, $plural]);
check(count($rows) === 1 && $rows[0]['id'] === '123', 'hanya kategori tepat dan tipe didukung');
check($rows[0]['rate'] === 50000.0 && $rows[0]['refill'] && $rows[0]['cancel'], 'harga per 1000 dan fitur');
$spaced = $service; $spaced['category_name']='  MOBILE LEGEND SQUAD VERIFIED  ';
check(count(v1_normalize_catalogue([$spaced])) === 1, 'kategori abaikan kapitalisasi dan spasi tepi');
$examples = [];
for ($i=1; $i<=6; $i++) { $item=$service; $item['id']=$i; $examples[]=$item; }
$matched = v1_normalize_catalogue($examples);
check(count($matched) === 6 && v1_find_service($matched, 'V1:6', 100)['id'] === '6', 'enam contoh kategori tepat ditampilkan dan validasi order memakai filter sama');
check(v1_find_service($rows, 'V1:123', 100)['name'] === 'Squad', 'validasi ID dan jumlah minimum');
foreach ([['123',100],['V1:456',100],['V1:123',99],['V1:123',200001]] as [$id,$qty]) {
    try { v1_find_service($rows,$id,$qty); check(false, 'ID atau jumlah harus ditolak'); } catch (RuntimeException $e) {}
}
$unit = $service; $unit['rate']=1; $unit['price']=50;
check(v1_normalize_catalogue([$unit])[0]['rate'] === 50000.0, 'harga dinormalisasi sesuai basis unit');
check(v1_parse_response('{"response":true,"data":{"id":12345,"price":23000}}',200)['id'] === 12345, 'respons sukses');
try { v1_parse_response('{"response":false,"message":"invalid"}',200); check(false,'penolakan eksplisit'); } catch (V1Reject $e) {}
foreach ([[false,0],['{"response":false}',500],['{}',200],['tidak valid',200]] as [$body,$code]) {
    try { v1_parse_response($body,$code); check(false,'hasil ambigu'); } catch (V1Reject $e) { check(false,'ambigu tidak boleh dianggap penolakan'); } catch (RuntimeException $e) {}
}
check(osx_provider_of('V1-12345') === 'v1pedia', 'status memakai provider baru');
check(osx_provider_of('V1-PENDING-0123456789abcdef') === null, 'pengiriman ambigu tidak dicek sebagai ID provider');
echo "PASS PHP V1: filter, harga, validasi, hasil ambigu, routing status.\n";
