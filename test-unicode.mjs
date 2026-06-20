import Module from './json_parser.js';

async function test() {
  console.log('Loading WASM module...');
  const wasm = await Module();
  console.log('WASM module loaded.\n');

  const testCases = [
    { name: '普通字符串', input: '{"name": "hello world"}' },
    { name: '简单转义', input: '{"text": "hello\\nworld"}' },
    { name: '基本 ASCII Unicode', input: '{"ch": "\\u0041"}' },
    { name: '中文 Unicode', input: '{"text": "\\u4f60\\u597d"}' },
    { name: '多字节 UTF-8', input: '{"emoji": "\\u2603"}' },
    { name: '代理对 (emoji)', input: '{"emoji": "\\uD83D\\uDE00"}' },
    { name: '多个转义混合', input: '{"text": "line1\\n\\u4f60\\u597d\\t\\u2603"}' },
    { name: '嵌套字符串', input: '{"a": {"b": {"c": "\\u0048\\u0065\\u006C\\u006C\\u006F"}}}' },
    { name: '数字和字符串混合', input: '{"count": 42, "name": "\\u004A\\u006F\\u0068\\u006E"}' },
    { name: '无效转义 - 不完整', input: '{"text": "\\u00"}' },
    { name: '无效转义 - 非十六进制', input: '{"text": "\\uXXXX"}' },
    { name: '空字符串', input: '{"text": ""}' },
    { name: '只含转义的字符串', input: '{"text": "\\n\\t\\r"}' },
    { name: '大数组含 Unicode', input: '{"arr": ["\\u0041", "\\u0042", "\\u0043"]}' },
  ];

  let passed = 0;
  let failed = 0;

  for (const tc of testCases) {
    console.log(`测试: ${tc.name}`);
    console.log(`  输入: ${tc.input}`);
    try {
      const result = wasm.parseJson(tc.input);
      console.log(`  success: ${result.success}`);
      console.log(`  total_time: ${(result.total_time * 1000).toFixed(4)} ms`);
      console.log(`  tokenize_time: ${(result.tokenize_time * 1000).toFixed(4)} ms`);
      console.log(`  parse_time: ${(result.parse_time * 1000).toFixed(4)} ms`);
      console.log(`  parsed_string_length: ${result.parsed_string_length}`);
      if (!result.success) {
        console.log(`  error: ${result.error_message}`);
      }

      try {
        const nativeResult = JSON.parse(tc.input);
        console.log(`  原生 JSON.parse 验证: 成功`);
        if (result.success) {
          passed++;
          console.log(`  ✅ 通过`);
        } else {
          failed++;
          console.log(`  ❌ WASM 解析失败但原生成功`);
        }
      } catch (e) {
        if (!result.success) {
          passed++;
          console.log(`  ✅ 正确检测到无效 JSON`);
        } else {
          failed++;
          console.log(`  ❌ WASM 解析成功但原生失败`);
        }
      }
    } catch (e) {
      failed++;
      console.log(`  ❌ 异常: ${e.message}`);
    }
    console.log('');
  }

  console.log('========================================');
  console.log(`测试完成: ${passed} 通过, ${failed} 失败`);
  console.log('========================================');
}

test().catch(console.error);
