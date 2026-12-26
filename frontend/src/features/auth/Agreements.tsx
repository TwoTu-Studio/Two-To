import { useState } from 'react'
import { AuthDialog } from './AuthDialog'

const policies = {
  用户协议: [
    [
      '你的账号',
      '请使用自己的用户名注册，并保管好登录信息。妥善保管密码和验证码。发现异常时，请停止在该设备上使用账号。',
    ],
    [
      '使用 Two-To',
      '你可以进行养宠测评、创建宠物档案并记录日记。请只填写你有权使用的内容，尊重他人的隐私。请勿冒用他人身份、批量注册或干扰服务。',
    ],
    [
      '养宠建议',
      '测评结果用于帮助你了解养宠需求。请结合实际生活条件作决定。宠物身体不适时请咨询兽医。',
    ],
  ],
  隐私政策: [
    [
      '创建账号',
      '我们会保存用户名、密码哈希、协议版本和确认时间。注册无需邮箱或手机号。绑定后会保存联系方式与验证时间。无需提供头像、生日或宠物资料。',
    ],
    [
      '发送验证码',
      '选择邮箱时，邮件服务商会处理邮箱地址和邮件内容。选择短信时，腾讯云短信会处理手机号和验证码，用于将验证码送达你。',
    ],
    [
      '登录与安全',
      '浏览器 Cookie 用于验证拼图和保存登录状态。验证期间，当前标签页会临时保存联系方式以便刷新后继续。我们使用请求来源信息限制频繁发码。',
    ],
    [
      '你的记录',
      '建档后，你提交的宠物资料和日记会保存在账号下。退出登录会结束当前会话，保留已保存的记录。',
    ],
  ],
}

export function Agreements({
  version,
  accepted,
  change,
}: {
  version: string
  accepted: boolean
  change: (accepted: boolean) => void
}) {
  const [reading, setReading] = useState<keyof typeof policies | null>(null)
  return (
    <>
      <div className="agreements">
        <input
          id="terms"
          type="checkbox"
          checked={accepted}
          required
          aria-label="同意用户协议和隐私政策"
          onChange={(e) => change(e.target.checked)}
        />
        <div>
          <label htmlFor="terms">我已阅读并同意</label>
          <button type="button" className="link" onClick={() => setReading('用户协议')}>
            《用户协议》
          </button>
          和
          <button type="button" className="link" onClick={() => setReading('隐私政策')}>
            《隐私政策》
          </button>
        </div>
      </div>
      {reading && (
        <AuthDialog title={reading} onClose={() => setReading(null)}>
          <p className="dialog-intro">Two-To · 试用版 {version}</p>
          <div className="agreement-copy">
            {policies[reading].map(([title, body]) => (
              <section key={title}>
                <h3>{title}</h3>
                <p>{body}</p>
              </section>
            ))}
          </div>
          <button type="button" className="primary" onClick={() => setReading(null)}>
            返回注册
          </button>
        </AuthDialog>
      )}
    </>
  )
}
