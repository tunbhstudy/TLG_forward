/**
 * Cầu nối JNI khởi chạy Node.js (libnode.so của nodejs-mobile) trong tiến trình Android,
 * đặt thư mục làm việc sang filesDir và thiết lập NO_OPEN=1 trước khi gọi node::Start.
 */
#include <jni.h>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#include <unistd.h>
#include "node.h"

/**
 * Chuyển mảng String Java thành argv C và khởi chạy vòng lặp sự kiện Node.js.
 */
extern "C" JNIEXPORT jint JNICALL
Java_com_tgzalorelay_RelayForegroundService_startNodeWithArguments(
    JNIEnv *env,
    jobject /* thiz */,
    jobjectArray arguments,
    jstring workDir) {

  // Đổi thư mục làm việc sang filesDir để config.json / dedupe.json ghi được trên Android
  if (workDir != nullptr) {
    const char *dirPath = env->GetStringUTFChars(workDir, nullptr);
    if (dirPath != nullptr) {
      chdir(dirPath);
      env->ReleaseStringUTFChars(workDir, dirPath);
    }
  }
  setenv("NO_OPEN", "1", 1);
  setenv("PORT", "3456", 1);

  jsize argc = env->GetArrayLength(arguments);
  std::vector<std::string> argStorage;
  argStorage.reserve(argc);

  size_t totalBytes = 0;
  for (jsize i = 0; i < argc; i++) {
    auto jstr = (jstring)env->GetObjectArrayElement(arguments, i);
    const char *cstr = env->GetStringUTFChars(jstr, nullptr);
    argStorage.emplace_back(cstr ? cstr : "");
    totalBytes += argStorage.back().size() + 1;
    if (cstr) env->ReleaseStringUTFChars(jstr, cstr);
    env->DeleteLocalRef(jstr);
  }

  // Cấp phát buffer liên tục theo yêu cầu của libuv / node::Start
  std::vector<char> contiguous(totalBytes);
  std::vector<char *> argv(argc);
  char *cursor = contiguous.data();
  for (jsize i = 0; i < argc; i++) {
    argv[i] = cursor;
    std::memcpy(cursor, argStorage[i].c_str(), argStorage[i].size() + 1);
    cursor += argStorage[i].size() + 1;
  }

  return node::Start(argc, argv.data());
}
