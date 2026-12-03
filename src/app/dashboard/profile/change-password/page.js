import React from 'react'
import Breadcrumb from '@/components/Breadcrumbs/Breadcrumb'
function ChangePassword() {
  return (
    <>
        <div className="mx-auto max-w-270">
          <Breadcrumb pageName={"profile"} additonalRoute={'change-password'} />
          
        </div>
    </>
  )
}

export default ChangePassword