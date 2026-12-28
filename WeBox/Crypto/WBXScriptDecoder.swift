import Foundation
import CryptoKit

/// WeBox 加密脚本（WBXJS1）解密：AES-256-GCM。
/// 格式：`WBXJS1.` + base64url(keyId[1] || nonce[12] || ciphertext || tag[16])；
/// AAD = "WBXJS1." + keyId；密钥表 = webox-script-keys.json（APK 根目录资源）。
enum WBXScriptDecoder {
    static func looksEncrypted(_ text: String) -> Bool {
        text.trimmingCharacters(in: .whitespacesAndNewlines).hasPrefix("WBXJS")
    }

    private static let keys: [String: String] = {
        guard let url = Bundle.main.url(forResource: "webox-script-keys", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: String] else {
            return [:]
        }
        return object
    }()

    static func decrypt(_ raw: String) throws -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.hasPrefix("WBXJS1.") else {
            throw ScriptError.message("此 WeBox 版本不支持该加密脚本格式")
        }
        guard trimmed.utf8.count <= 3 * 1024 * 1024 else {
            throw ScriptError.message("WeBox 加密包超过 3 MB 限制")
        }
        var body = String(trimmed.dropFirst(7))
        while let last = body.last, last == "\n" || last == "\r" || last == " " || last == "\t" { body.removeLast() }
        guard let blob = base64URLDecode(body) else {
            throw ScriptError.message("WeBox 加密脚本的 Base64URL 格式无效")
        }
        guard blob.count >= 30, blob.count < 2 * 1024 * 1024 + 22 else {
            throw ScriptError.message("WeBox 加密脚本无正文或超过 2 MB 限制")
        }
        let kid = blob[0]
        let nonceBytes = blob.subdata(in: 1..<13)
        let ciphertext = blob.subdata(in: 13..<(blob.count - 16))
        let tag = blob.subdata(in: (blob.count - 16)..<blob.count)
        guard let encodedKey = keys[String(kid)] else {
            throw ScriptError.message("此 WeBox 版本不支持加密脚本的密钥编号")
        }
        guard let keyData = Data(base64Encoded: encodedKey), keyData.count == 32 else {
            throw ScriptError.message("WeBox 加密脚本密钥配置无效")
        }
        var aad = Data("WBXJS1.".utf8)
        aad.append(kid)
        do {
            let nonce = try AES.GCM.Nonce(data: nonceBytes)
            let box = try AES.GCM.SealedBox(nonce: nonce, ciphertext: ciphertext, tag: tag)
            let plain = try AES.GCM.open(box, using: SymmetricKey(data: keyData), authenticating: aad)
            guard let text = String(data: plain, encoding: .utf8) else {
                throw ScriptError.message("WeBox 加密脚本的正文不是有效 UTF-8")
            }
            return text
        } catch let error as ScriptError {
            throw error
        } catch {
            throw ScriptError.message("WeBox 加密脚本认证失败，文件可能已损坏")
        }
    }

    private static func base64URLDecode(_ value: String) -> Data? {
        var text = value.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        let rem = text.count % 4
        if rem == 1 { return nil }
        if rem > 0 { text += String(repeating: "=", count: 4 - rem) }
        return Data(base64Encoded: text)
    }
}
