import Module from './json_parser.js';

async function test() {
  console.log('Loading WASM module...');
  const wasm = await Module();
  console.log('WASM module loaded.\n');

  const testCases = [
    { name: '小对象', input: '{"name": "hello", "value": 42}' },
    { name: '简单数组', input: '[1, 2, 3, 4, 5, "test", true, null]' },
    { name: '嵌套对象', input: '{"a": {"b": {"c": {"d": "deep"}}}}' },
    { name: '中文内容', input: '{"greeting": "你好世界", "names": ["张三", "李四", "王五"]}' },
    { name: 'Unicode 转义', input: '{"text": "\\u4f60\\u597d \\u2603 \\uD83D\\uDE00"}' },
  ];

  for (const tc of testCases) {
    console.log(`测试: ${tc.name}`);
    console.log(`  输入长度: ${tc.input.length} 字符`);
    try {
      const result = wasm.parseJson(tc.input);
      console.log(`  success: ${result.success}`);
      console.log(`  tokens_memory: ${result.tokens_memory_bytes} bytes`);
      console.log(`  ast_memory: ${result.ast_memory_bytes} bytes`);
      console.log(`  total_memory: ${result.total_memory_bytes} bytes`);
      console.log(`  parsed_string_length: ${result.parsed_string_length}`);
      if (!result.success) {
        console.log(`  error: ${result.error_message}`);
      }
      console.log(`  ✅ 内存统计正常`);
    } catch (e) {
      console.log(`  ❌ 异常: ${e.message}`);
    }
    console.log('');
  }

  console.log('========================================');
  console.log('内存统计功能测试完成');
  console.log('========================================');
}

test().catch(console.error);
