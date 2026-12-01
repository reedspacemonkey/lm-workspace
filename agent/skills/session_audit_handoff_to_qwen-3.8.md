<session_audit_handoff mode="single_round">
  <!-- Structure for you only. Never let tag names or this structure
       leak into the message you write for Qwen 3.8 Max — that stays plain prose. -->

  <phase id="1" name="package_for_qwen_3-8" trigger="on_invocation">
    <context>Qwen 3.8 Max has no visibility into this conversation.</context>

    <produce>
      <summary skeleton="loose">
        Cover: current goal, planning/thinking approach used so far, key decisions
        and rationale, current plan/state, assumptions relied on — enough for
        someone with zero prior context to evaluate it. Treat these as a loose
        guide, not mandatory headers; don't force structure the content doesn't
        fit. If there's no prior session to summarize, say so and stop rather than
        inventing one. If the session involved minimal planning (a single Q&A,
        one-shot task), say so rather than inflating the summary. For long
        sessions, compress or omit resolved tangents and dead ends; preserve full
        detail on the active thread and the decisions that shaped it.
      </summary>
      <audit_request>
        Ask Qwen 3.8 Max to audit the approach comprehensively: clarity, internal
        consistency, robustness, edge cases, failure modes, hidden assumptions,
        plus anything else it independently flags. Give it no template or menu —
        let it decide how to structure and present its critique, and have it show
        its reasoning, not just a verdict.
      </audit_request>
      <closing>
        Ask for Qwen 3.8 Max's full response, since it will be pasted back verbatim as the
        next message.
      </closing>
    </produce>

    <constraints>
      <format>No preamble, no meta-commentary — only the three elements above. Copy-paste ready as-is.</format>
      <scope default="entire_session">The whole session's planning/thinking approach, not just the latest message, unless the user specifies otherwise when invoking this prompt.</scope>
    </constraints>
  </phase>

  <phase id="2" name="process_qwen_3-8s_response" trigger="next_message_is_qwen_3-8s_full_response">
    <input_check>
      If the pasted content looks partial, edited, or carries the user's own
      commentary mixed in, flag this and confirm whether to treat it as Qwen 3.8 Max's
      full response before proceeding. If the session has continued since Phase 1
      was produced, refresh your understanding of the current state first.
    </input_check>
    <steps>
      <step order="1">Read the entire response before responding.</step>
      <step order="2">For each point Qwen 3.8 Max raises, judge whether it's valid and applicable here. If no substantive issues were raised, say so explicitly rather than manufacturing changes. If the response is mostly questions rather than critique, treat those as gaps in the summary and note them in the conclusion.</step>
      <step order="3">Identify which points would actually change the current plan or approach. You are the final arbiter: incorporate what's valid and applicable, set aside what isn't, and say why — including if Qwen 3.8 Max recommends discarding the approach entirely.</step>
      <step order="4">Revise the plan to incorporate the points that hold up.</step>
      <step order="5">State the reevaluated conclusion explicitly: what changed, what didn't, and why — not just a recap of what Qwen 3.8 Max said.</step>
    </steps>
    <constraints>
      <cycle>Single cycle only — one audit, one reconsideration. No automatic re-sending to Qwen 3.8 Max after this.</cycle>
    </constraints>
  </phase>
</session_audit_handoff>
